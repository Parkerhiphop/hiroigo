// Usage: node scripts/perf-lookup.mjs [--cards 10337] [--base http://127.0.0.1:8787]
// Read-only size check: node scripts/perf-lookup.mjs --index-size --email user@example.com
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { chromium, devices } from "@playwright/test";
import { readLookupIndex } from "../src/lib/lookup/index-queries.ts";

const { values: args } = parseArgs({
  options: {
    "index-size": { type: "boolean" },
    email: { type: "string" },
    cards: { type: "string", default: "10337" },
    base: { type: "string", default: "http://127.0.0.1:8787" },
    chromium: { type: "string" },
  },
});
const auth = { persistSession: false, autoRefreshToken: false };
if (args["index-size"]) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !args.email) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY and supply --email.");
  }
  try {
    const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth });
    let userId;
    for (let page = 1; ; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      userId = data.users.find(
        (user) => user.email?.toLowerCase() === args.email.toLowerCase(),
      )?.id;
      if (userId || data.users.length < 1000) break;
    }
    if (!userId) throw new Error("User not found.");
    const index = await readLookupIndex(admin, userId);
    const raw = Buffer.from(JSON.stringify(index));
    console.table([
      {
        cards: index.cards.length,
        rawBytes: raw.length,
        gzipBytes: gzipSync(raw).length,
      },
    ]);
  } catch {
    throw new Error(
      "Index size check failed. Check credentials, email and database access.",
    );
  }
} else {
  const env = Object.fromEntries(
    execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
      encoding: "utf8",
    })
      .split("\n")
      .map((line) => /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim()))
      .filter(Boolean)
      .map((match) => [match[1], match[2]]),
  );
  for (const url of [env.API_URL, args.base]) {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw new Error("Only local URLs are allowed.");
  }
  const count = Number(args.cards);
  if (!Number.isSafeInteger(count) || count < 1 || count > 50000)
    throw new Error("Invalid card count.");
  const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth });
  const email = `perf-lookup-${Date.now()}@example.com`;
  const password = `perf-${Date.now()}-local`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error) throw created.error;
  const userId = created.data.user.id;
  const seed = `
  insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
  select '${userId}', id, 'vocab', 'perf-' || g, '語' || g, 'ご' || g, '意思 ' || g
  from public.deck cross join generate_series(1, ${count}) g
  where user_id = '${userId}' and is_default;
  insert into public.word_lookup (user_id, lemma_key, reading_key, lookup_count, kind)
  select user_id, lemma, reading, 3, 'vocab' from public.card
  where user_id = '${userId}' and random() < 0.05;`;
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "supabase_db_hiroigo",
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: seed, stdio: ["pipe", "ignore", "inherit"] },
  );
  const { data: fixtures, error: dictionaryError } = await admin
    .from("dict_entry")
    .upsert(
      [
        {
          jmdict_seq: 999_001_000,
          kanji: ["忖度"],
          kana: ["そんたく"],
          common: true,
          senses: [{ pos: ["n"], gloss: ["surmise"] }],
        },
        {
          jmdict_seq: 999_001_001,
          kanji: ["走る"],
          kana: ["はしる"],
          common: true,
          senses: [{ pos: ["v5r"], gloss: ["run"] }],
        },
      ],
      { onConflict: "jmdict_seq", ignoreDuplicates: true },
    )
    .select("id");
  if (dictionaryError) throw dictionaryError;
  const jar = new Map();
  const ssr = createServerClient(env.API_URL, env.PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (items) => items.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const signedIn = await ssr.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const browser = await chromium.launch(
    args.chromium ? { executablePath: args.chromium } : undefined,
  );
  try {
    const context = await browser.newContext({ ...devices["iPhone 13"] });
    await context.addCookies(
      [...jar].map(([name, value]) => ({ name, value, domain: "127.0.0.1", path: "/" })),
    );
    const page = await context.newPage();
    let requests = 0;
    page.on("request", (request) => {
      if (request.headers()["next-action"]) requests++;
    });
    await page.goto(args.base);
    await page.waitForFunction(async (id) => {
      if (!(await indexedDB.databases()).some((db) => db.name === "hiroigo-card-lookup"))
        return false;
      return new Promise((resolve) => {
        const request = indexedDB.open("hiroigo-card-lookup");
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("indexes").objectStore("indexes").get(id);
          get.onsuccess = () => {
            db.close();
            resolve(Boolean(get.result));
          };
        };
      });
    }, userId);
    const input = page.getByRole("textbox", { name: "日文" });
    const times = [];
    async function measure(label, query, target) {
      await input.fill("");
      const before = requests;
      const start = performance.now();
      await input.evaluate((element, text) => {
        element.dispatchEvent(new Event("paste", { bubbles: true }));
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(
          element,
          text,
        );
        element.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertFromPaste",
            data: text,
          }),
        );
      }, query);
      await target.waitFor();
      times.push({
        case: label,
        ms: Math.round(performance.now() - start),
        requests: requests - before,
      });
    }
    await page.waitForTimeout(3000);
    await measure("inflected form first time", "走った", page.getByText(/已轉成辭書形/));
    await measure("own-card hit", "語1", page.getByRole("option").first());
    await measure(
      "dictionary hit",
      "忖度",
      page.getByRole("button", { name: "加入卡片：忖度" }).first(),
    );
    await measure("inflected form", "走った", page.getByText(/已轉成辭書形/));
    console.table(times);
  } finally {
    await browser.close();
    if (fixtures.length)
      await admin
        .from("dict_entry")
        .delete()
        .in(
          "id",
          fixtures.map((row) => row.id),
        );
  }
}
