// Measures review speed against the local Workers preview (P1, docs/product/slices/p1.md).
//
// Usage:
//   pnpm db:start && pnpm build:vinext && pnpm preview:workers   # in another shell
//   node scripts/perf-review.mjs [--cards 10337] [--ratings 10] [--base http://127.0.0.1:8787]
//
// It creates a throwaway account in local Supabase with the given number of
// vocab cards, then times: rating → next card, switching tabs → 複習, and the
// size of each rating response. It refuses any non-local URL.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

const require = createRequire(import.meta.url);
const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");
const { chromium, devices } = require("@playwright/test");

const { values: args } = parseArgs({
  options: {
    cards: { type: "string", default: "10337" },
    states: { type: "string" },
    due: { type: "string", default: "70" },
    ratings: { type: "string", default: "10" },
    base: { type: "string", default: "http://127.0.0.1:8787" },
    chromium: { type: "string" },
  },
});
const cards = Number(args.cards);
const states = Number(args.states ?? Math.round(cards * 0.2));
const due = Number(args.due);
const ratings = Number(args.ratings);

const env = Object.fromEntries(
  execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], { encoding: "utf8" })
    .split("\n")
    .map((line) => /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim()))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]),
);
for (const url of [env.API_URL, args.base]) {
  if (!url || new URL(url).hostname !== "127.0.0.1") {
    throw new Error(`refusing to run against a non-local URL: ${url}`);
  }
}

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const email = `perf-review-${Date.now()}@example.com`;
const password = `perf-${Date.now()}-local`;
const created = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});
if (created.error) throw created.error;
const userId = created.data.user.id;

const seed = `
do $$
declare v_deck uuid;
begin
  select id into v_deck from public.deck where user_id = '${userId}' and is_default;
  insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh, created_at)
  select '${userId}', v_deck, 'vocab', 'perf-' || g, '語' || g, 'ご' || g, '意思 ' || g,
    now() - (g || ' minutes')::interval
  from generate_series(1, ${cards}) g;
  insert into public.card_context (user_id, card_id, snippet, translation)
  select user_id, id, '例文 ' || dedupe_key, '例句'
  from public.card where user_id = '${userId}' and random() < 0.3;
  insert into public.word_lookup (user_id, lemma_key, reading_key, lookup_count, kind)
  select '${userId}', lemma, reading, 3, 'vocab'
  from public.card where user_id = '${userId}' and random() < 0.05;
  insert into public.review_state (user_id, card_id, template, state, due, stability, difficulty,
    elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review, fsrs_version)
  select user_id, id, 'recognition', 2,
    case when rn <= ${due} then now() - interval '1 hour'
      else now() + ((rn % 60) + 1 || ' days')::interval end,
    5, 5, 3, 3, 3, 0, 0, now() - interval '3 days', 'ts-fsrs@5.4.2/FSRS-6'
  from (select id, user_id, row_number() over (order by created_at) rn
        from public.card where user_id = '${userId}') c
  where rn <= ${states};
end $$;`;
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
const context = await browser.newContext({ ...devices["iPhone 13"] });
const host = new URL(args.base).hostname;
await context.addCookies(
  [...jar].map(([name, value]) => ({ name, value, domain: host, path: "/" })),
);
const page = await context.newPage();
const loaded = () =>
  page.waitForFunction(() => !/載入中…|正在讀取/.test(document.body.innerText), null, {
    timeout: 30_000,
  });

const actions = [];
page.on("requestfinished", async (request) => {
  if (!request.headers()["next-action"]) return;
  const sizes = await request.sizes().catch(() => null);
  actions.push({
    rating: (request.postData() ?? "").includes("stateBefore"),
    bytes: sizes?.responseBodySize ?? -1,
  });
});

await page.goto(`${args.base}/`);
await loaded();

const tabSwitches = [];
for (let round = 0; round < 3; round += 1) {
  const nav = page.getByRole("navigation", { name: "主要導覽" }).last();
  await nav.getByRole("link", { name: "卡片" }).click();
  await page.waitForURL(/\/cards$/);
  await loaded();
  const started = Date.now();
  await nav.getByRole("link", { name: "複習" }).click();
  await page.getByRole("button", { name: /開始複習/ }).waitFor({ timeout: 30_000 });
  tabSwitches.push(Date.now() - started);
}

const rateTimes = [];
await page.getByRole("button", { name: /開始複習/ }).click();
for (let index = 0; index < ratings; index += 1) {
  await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
  await page.getByRole("button", { name: /^良好/ }).waitFor();
  const started = Date.now();
  await page.keyboard.press("3");
  await page.waitForFunction(
    () =>
      document.body.innerText.includes("顯示答案（空白鍵）") ||
      document.body.innerText.includes("今天複習完了"),
    null,
    { timeout: 30_000 },
  );
  rateTimes.push(Date.now() - started);
}
await page.waitForFunction(() => !document.body.innerText.includes("送出中"), null, {
  timeout: 60_000,
});
await page.waitForTimeout(1_000);
await browser.close();

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const ratingBytes = actions.filter((item) => item.rating).map((item) => item.bytes);
console.log(`account: ${cards} cards, ${states} review states, ${due} due`);
console.log(
  `rating → next card   median ${median(rateTimes)} ms   [${rateTimes.join(", ")}]`,
);
console.log(
  `tab → 複習           median ${median(tabSwitches)} ms   [${tabSwitches.join(", ")}]`,
);
console.log(
  `rating response      max ${Math.max(...ratingBytes)} B   (${ratingBytes.length} sent)`,
);
