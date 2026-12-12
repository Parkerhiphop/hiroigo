import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { parseArgs } from "node:util";

import { createClient } from "@supabase/supabase-js";

import {
  mapImportNote,
  planImport,
  type ImportNote,
} from "../src/lib/anki/import-plan.ts";
import { readImportSource } from "../src/lib/anki/import-source.ts";
import { withAnkiPackage, type AnkiPackage } from "../src/lib/anki/package.ts";
import type { Database, Json } from "../src/lib/supabase/database.types.ts";
import { selectAll } from "../src/lib/supabase/select-all.ts";
import { loadNodeLinderaTokenizer } from "../src/lib/tokenize/lindera-node.ts";
import { createFileBucket, localAudioDir } from "../src/lib/tts/audio-bucket.ts";
import { audioContentType } from "../src/lib/tts/audio-content-type.ts";

import {
  ImportError,
  localUrl,
  productionConfig,
  redactDebug,
  runConfirmedProductionImport,
} from "./anki-import-production.ts";
import { createR2AudioWriter } from "./anki-import-r2.ts";

const CHUNK_SIZE = 75;
const REPORT_MODE = 0o600;
const cliArgs = process.argv.slice(process.argv[2] === "--" ? 3 : 2);
const separator = cliArgs.indexOf("--");
const debug = cliArgs
  .slice(0, separator === -1 ? undefined : separator)
  .includes("--debug");
let adminKey: string | undefined;

function localAdminClient() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (configuredUrl) localUrl(configuredUrl);

  let key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let url = configuredUrl;
  if (!key || !url) {
    let status: string;
    try {
      status = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      throw new ImportError(
        "Could not read local Supabase status. Start the local stack or supply its URL and service role key in the environment.",
      );
    }
    const env = new Map(
      [...status.matchAll(/^(\w+)="([^"]*)"$/gm)].map((match) => [match[1], match[2]]),
    );
    const statusUrl = env.get("API_URL");
    const normalize = (value: string) =>
      localUrl(value).replace("://localhost", "://127.0.0.1");
    if (!statusUrl || (url && normalize(url) !== normalize(statusUrl))) {
      throw new ImportError("The Supabase URL must match the local stack.");
    }
    url ??= statusUrl;
    key ??= env.get("SERVICE_ROLE_KEY") ?? env.get("SECRET_KEY");
  }
  if (!url || !key)
    throw new ImportError("Local Supabase URL and service role key are required.");
  return adminClient(localUrl(url), key);
}

function adminClient(origin: string, key: string) {
  adminKey = key;
  return createClient<Database>(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const requested = new URL(input instanceof Request ? input.url : String(input));
        if (requested.origin !== origin) throw new Error("Unexpected Supabase origin");
        return fetch(input, { ...init, redirect: "error" });
      },
    },
  });
}

type Admin = ReturnType<typeof adminClient>;

function checked<T>(
  result: { data: T; error: { code?: string } | null },
  operation: string,
) {
  if (result.error || result.data === null) {
    const code = result.error?.code;
    throw new ImportError(
      code && /^[A-Z0-9]{5,12}$/.test(code)
        ? `${operation} failed (${code}).`
        : `${operation} failed.`,
    );
  }
  return result.data as NonNullable<T>;
}

function loadBatch(admin: Admin, userId: string, id: string) {
  return admin
    .from("import_batch")
    .select("status, counts")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
}

function dryRunCounts() {
  return {
    new: 0,
    merged: 0,
    failedByReason: { reading_unresolved: 0, required: 0, audio_missing: 0 },
    skippedNoteTypes: { cloze: 0, unmapped: 0 },
  };
}

type DeckPlan = ReturnType<typeof dryRunCounts> & {
  filename: string;
  deck: string;
  audioFiles: number;
};

function recordOutcome(
  summary: ReturnType<typeof dryRunCounts>,
  outcome: ReturnType<typeof planImport>[number],
  audioMissing: boolean,
) {
  if (outcome === "cloze" || outcome === "unmapped") summary.skippedNoteTypes[outcome]++;
  if (outcome === "required" || outcome === "reading_unresolved")
    summary.failedByReason[outcome]++;
  if (outcome === "new" || outcome === "merged") summary[outcome]++;
  if (audioMissing) summary.failedByReason.audio_missing++;
}

function batchOffset(counts: Json) {
  if (
    counts &&
    typeof counts === "object" &&
    !Array.isArray(counts) &&
    typeof counts.processed === "number"
  ) {
    return counts.processed;
  }
  throw new ImportError("Import progress is invalid.");
}

async function findUser(admin: Admin, email: string, target: string) {
  const perPage = 200;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new ImportError(`Could not list ${target} Supabase users.`);
    const user = data.users.find(
      (user) => user.email?.toLowerCase() === email.toLowerCase(),
    );
    if (user) return user;
    if (data.users.length < perPage)
      throw new ImportError(`The email was not found in ${target} Supabase.`);
  }
}

async function packageId(path: string, userId: string) {
  const hash = createHash("sha256").update(`anki-import:${userId}:`);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const id = hash.digest("hex").slice(0, 32);
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-8${id.slice(13, 16)}-a${id.slice(17, 20)}-${id.slice(20)}`;
}

type Clip = { hash: string; extension: string; bytes: number; text: string };
type Mapping = Awaited<ReturnType<typeof mapImportNote>>;

function mediaResolver(
  pkg: AnkiPackage,
  userId: string,
  existing: Map<string, string>,
  put?: (key: string, value: Uint8Array) => Promise<unknown>,
) {
  const byName = new Map<string, Clip | null>();
  const newFiles = new Set<string>();

  async function clipFor(name: string, text: string): Promise<Clip | null> {
    if (byName.has(name)) return byName.get(name) ?? null;
    const extension = extname(name).slice(1).toLowerCase();
    const bytes = audioContentType(name) ? pkg.readMediaFile(name) : null;
    if (!bytes?.length) {
      byName.set(name, null);
      return null;
    }

    const hash = createHash("sha256").update(bytes).digest("hex");
    const storedExtension = existing.get(hash) ?? extension;
    if (!existing.has(hash)) {
      if (put) await put(`${userId}/${hash}.${storedExtension}`, bytes);
      existing.set(hash, storedExtension);
      newFiles.add(hash);
    }
    const clip = {
      hash,
      extension: storedExtension,
      bytes: bytes.length,
      text: [...text].slice(0, 2000).join(""),
    };
    byName.set(name, clip);
    return clip;
  }

  return {
    newFiles,
    async prepare(note: ImportNote, mapping: Mapping) {
      const identity = { id: note.id, guid: note.guid };
      if ("skip" in mapping) return { ...identity, ...mapping };
      if ("error" in mapping)
        return { ...identity, issues: [{ reason: mapping.error, detail: note.type }] };

      const clips = new Map<string, Clip>();
      const missing = new Set<string>();
      async function resolve(sounds: string[], text: string) {
        const hashes = new Set<string>();
        for (const sound of sounds) {
          const clip = await clipFor(sound, text);
          if (clip) {
            clips.set(clip.hash, clip);
            hashes.add(clip.hash);
          } else {
            missing.add(sound);
          }
        }
        return [...hashes];
      }

      const [audio, ...additional] = await resolve(mapping.sounds, mapping.headline);
      const contexts: {
        snippet: string;
        translation?: string;
        note?: string;
        audio?: string;
      }[] = [];
      for (const { sounds, ...context } of mapping.contexts) {
        const hashes = await resolve(sounds, context.snippet);
        for (const hash of hashes.length ? hashes : [undefined])
          contexts.push({ ...context, audio: hash });
      }
      for (const hash of additional)
        contexts.push({ snippet: mapping.headline, audio: hash });
      return {
        ...identity,
        card: mapping.card,
        headline: mapping.headline,
        audio,
        contexts,
        clips: [...clips.values()],
        issues: missing.size
          ? [{ reason: "audio_missing", detail: [...missing].join("\n") }]
          : [],
      };
    },
  };
}

async function report(admin: Admin, userId: string, batchId: string) {
  const { data, error } = await selectAll(
    admin
      .from("import_error")
      .select("id, anki_note_id, reason, detail")
      .eq("user_id", userId)
      .eq("batch_id", batchId),
    [{ column: "id" }],
  );
  if (error) throw new ImportError("Could not load the import error report.");
  if (!data.length) return;
  const directory = join(tmpdir(), "hiroigo-anki-reports");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, `${batchId}.json`);
  await writeFile(path, JSON.stringify(data, null, 2) + "\n", { mode: REPORT_MODE });
  console.log(`Error report written to ${path}`);
}

async function main() {
  const { positionals, values } = parseArgs({
    args: cliArgs,
    allowPositionals: true,
    options: {
      email: { type: "string" },
      "dry-run": { type: "boolean" },
      debug: { type: "boolean" },
      production: { type: "boolean" },
    },
  });
  if (!positionals.length || !values.email?.trim()) {
    throw new ImportError(
      "Usage: pnpm anki:import --email <email> [--production] [--dry-run] [--debug] <package> ...",
    );
  }

  const production = values.production ? productionConfig(process.env) : undefined;
  const target = production ? "production" : "local";
  const admin = production
    ? adminClient(production.url.origin, production.serviceRoleKey)
    : localAdminClient();
  const email = values.email.trim();
  const user = await findUser(admin, email, target);
  const userId = user.id;
  const dryRun = values["dry-run"] ?? false;
  const [notes, cards, clips] = await Promise.all([
    selectAll(admin.from("anki_import_note").select("anki_guid").eq("user_id", userId), [
      { column: "anki_guid" },
    ]),
    dryRun || production
      ? selectAll(admin.from("card").select("dedupe_key").eq("user_id", userId), [
          { column: "id" },
        ])
      : Promise.resolve({ data: [], error: null }),
    selectAll(
      admin
        .from("audio_clip")
        .select("id, voice, r2_key")
        .eq("user_id", userId)
        .eq("model", "anki-import")
        .eq("provider", "anki"),
      [{ column: "id" }],
    ),
  ]);
  if (notes.error || cards.error || clips.error)
    throw new ImportError(`Could not load ${target} import checkpoints.`);
  const imported = new Set(notes.data.map((note) => note.anki_guid));
  const keys = new Set(cards.data.map((card) => card.dedupe_key));
  const storedAudio = new Map(
    clips.data.map((clip) => [clip.voice, extname(clip.r2_key).slice(1)]),
  );
  let tokenizer: ReturnType<typeof loadNodeLinderaTokenizer> | undefined;
  const localTokenizer = {
    tokenize: async (text: string) =>
      (await (tokenizer ??= loadNodeLinderaTokenizer())).tokenize(text),
  };

  async function runPackages(preview: boolean) {
    // Planning mutates its own checkpoints so the write pass starts from the database state.
    const completed = new Set(imported);
    const audio = new Map(storedAudio);
    const plans: DeckPlan[] = [];
    const writer = preview
      ? undefined
      : production
        ? createR2AudioWriter(production.r2)
        : { put: createFileBucket(localAudioDir()).put, flush: undefined };
    for (const path of positionals) {
      await withAnkiPackage(path, async (pkg) => {
        const filename = basename(path);
        const source = readImportSource(pkg.db, basename(path, extname(path)));
        const counts = {
          total: source.notes.length,
          processed: 0,
          suspended: source.suspended,
          buried: source.buried,
          revlog: source.revlog,
        };
        const media = mediaResolver(pkg, userId, audio, writer?.put);
        if (preview) {
          const summary = dryRunCounts();
          const decks = new Map(
            production
              ? source.decks.map((name) => [
                  name,
                  { ...dryRunCounts(), audio: new Set<string>() },
                ])
              : [],
          );
          let offset = 0;
          if (production) {
            const batch = await loadBatch(admin, userId, await packageId(path, userId));
            if (batch.error) throw new ImportError("Could not load the import batch.");
            if (batch.data) offset = batchOffset(batch.data.counts);
          }
          for (const note of source.notes.slice(offset)) {
            if (completed.has(note.guid)) continue;
            const mapping = await mapImportNote(note, localTokenizer);
            const [outcome] = planImport([{ guid: note.guid, mapping }], keys, completed);
            const prepared =
              outcome === "new" || outcome === "merged"
                ? await media.prepare(note, mapping)
                : undefined;
            const noteClips = prepared && "clips" in prepared ? prepared.clips : [];
            const audioMissing =
              prepared !== undefined &&
              "issues" in prepared &&
              prepared.issues.some((issue) => issue.reason === "audio_missing");
            recordOutcome(summary, outcome, audioMissing);
            for (const name of note.decks) {
              const deck = decks.get(name);
              if (!deck) continue;
              recordOutcome(deck, outcome, audioMissing);
              for (const clip of noteClips) {
                if (!storedAudio.has(clip.hash)) deck.audio.add(clip.hash);
              }
            }
          }
          if (production) {
            for (const [deck, { audio, ...counts }] of decks) {
              plans.push({ filename, deck, ...counts, audioFiles: audio.size });
            }
          } else {
            console.log(
              JSON.stringify({
                ...counts,
                processed: counts.total,
                ...summary,
                audioFiles: media.newFiles.size,
              }),
            );
          }
          return;
        }

        const id = await packageId(path, userId);
        const start = await admin.from("import_batch").upsert(
          {
            id,
            user_id: userId,
            filename,
            mapping: { decks: source.decks },
            counts,
          },
          { onConflict: "id", ignoreDuplicates: true },
        );
        if (start.error) throw new ImportError("Could not start the import batch.");
        const batch = checked(await loadBatch(admin, userId, id), "Loading import batch");
        if (batch.status === "done" || batch.status === "partial") {
          console.log(JSON.stringify({ new: 0, merged: 0, audioFiles: 0 }));
          await report(admin, userId, id);
          return;
        }
        let offset = batchOffset(batch.counts);
        let result = batch.counts;
        try {
          do {
            const chunk = source.notes.slice(offset, offset + CHUNK_SIZE);
            const prepared = [];
            const pending = new Set<string>();
            for (const note of chunk) {
              if (completed.has(note.guid) || pending.has(note.guid)) {
                prepared.push({ id: note.id, guid: note.guid });
                continue;
              }
              const entry = await media.prepare(
                note,
                await mapImportNote(note, localTokenizer),
              );
              if ("card" in entry) pending.add(note.guid);
              prepared.push(entry);
            }
            await writer?.flush?.();
            result = checked(
              await admin.rpc("apply_anki_import_chunk", {
                p_user_id: userId,
                p_batch_id: id,
                p_offset: offset,
                p_notes: prepared,
                p_finish: offset + chunk.length === counts.total,
              }),
              "Writing import chunk",
            );
            offset = batchOffset(result);
            for (const note of prepared) {
              if ("card" in note) completed.add(note.guid);
            }
          } while (offset < counts.total);
        } catch (error) {
          await admin
            .from("import_batch")
            .update({ status: "failed", finished_at: new Date().toISOString() })
            .eq("id", id)
            .eq("user_id", userId)
            .in("status", ["running", "failed"])
            .eq("counts->>processed", String(offset));
          throw error;
        }
        console.log(JSON.stringify(result));
        await report(admin, userId, id);
      });
    }
    return plans;
  }

  if (production) {
    await runConfirmedProductionImport({
      plan: async () => {
        const plans = await runPackages(true);
        console.log(`Target host: ${production.url.hostname}`);
        console.log(`User: ${user.email ?? email}`);
        for (const plan of plans) console.log(JSON.stringify(plan));
      },
      prompt: () => console.log('Type "import" and press Enter to write to production.'),
      input: process.stdin,
      dryRun,
      write: async () => {
        await runPackages(false);
      },
    });
  } else {
    await runPackages(dryRun);
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof ImportError
      ? error.message
      : "Anki import could not complete. Check the package paths, arguments, and target services.",
  );
  if (debug) {
    if (error instanceof Error) {
      const summary = `${error.name}: ${error.message}`;
      const stack = error.stack?.startsWith(summary)
        ? error.stack.slice(summary.length)
        : error.stack
          ? `\n${error.stack}`
          : "";
      console.error(redactDebug(summary + stack, process.env, adminKey));
    } else {
      console.error(
        redactDebug(
          typeof error === "string" ? error : "A non-Error value was thrown.",
          process.env,
          adminKey,
        ),
      );
    }
  }
  process.exitCode = 1;
});
