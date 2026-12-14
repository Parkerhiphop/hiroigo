import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "../src/lib/supabase/database.types.ts";
import {
  ImportError,
  localSupabaseConfig,
  productionSupabaseConfig,
  runConfirmedProductionImport,
} from "./anki-import-production.ts";
import { transformDictionary } from "./jmdict-transform.ts";

const VERSION = "3.6.2+20261208010459";
const SHA256 = "e7c338cdec0beea69fc26d6274a41ad9db1a94719ad9b3285df9f2efd41419d0";
const ARCHIVE_BYTES = 11_589_099;
const ASSET = `jmdict-eng-${VERSION}.json.tgz`;
const ASSET_URL = `https://github.com/scriptin/jmdict-simplified/releases/download/${encodeURIComponent(VERSION)}/${encodeURIComponent(ASSET)}`;
const CACHE = ".cache/jmdict";
const BATCH_SIZE = 1_000;

function verifyArchive(bytes: Buffer) {
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== SHA256 || bytes.length !== ARCHIVE_BYTES) {
    throw new ImportError(
      `JMdict archive size or SHA-256 mismatch. Remove ${join(CACHE, ASSET)} if cached and retry.`,
    );
  }
}

async function cacheArchive() {
  const path = join(CACHE, ASSET);
  const cached = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (cached) {
    verifyArchive(cached);
    return path;
  }

  const response = await fetch(ASSET_URL, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok)
    throw new ImportError(`JMdict download failed (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  verifyArchive(bytes);
  await mkdir(CACHE, { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temp, bytes);
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
  return path;
}

async function main() {
  const args = process.argv.slice(process.argv[2] === "--" ? 3 : 2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--production")) {
    throw new ImportError("Usage: pnpm dict:import [-- --production]");
  }
  const production = args.length ? productionSupabaseConfig(process.env) : null;
  const { origin, serviceRoleKey } = production
    ? { origin: production.url.origin, serviceRoleKey: production.serviceRoleKey }
    : localSupabaseConfig();
  const admin = createClient<Database>(origin, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error" }) },
  });

  const existing = await admin
    .from("dict_import")
    .select("sha256, entry_count")
    .eq("version", VERSION)
    .maybeSingle();
  if (existing.error)
    throw new ImportError(
      "Could not read the dictionary import log. Apply the migrations and check the Supabase credentials.",
    );
  if (existing.data?.sha256 === SHA256) {
    console.log(
      `JMdict ${VERSION} already imported (${existing.data.entry_count} entries).`,
    );
    return;
  }
  if (existing.data)
    throw new ImportError(`JMdict ${VERSION} is recorded with a different SHA-256.`);

  const archive = await cacheArchive();
  const json = execFileSync("tar", ["-xOzf", archive], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const rows = transformDictionary(JSON.parse(json));
  const plan = async () => {
    const size = await admin.rpc("dict_import_database_size");
    console.log(`Target host: ${new URL(origin).hostname}`);
    console.log(`JMdict version: ${VERSION}`);
    console.log(`Entries: ${rows.length}`);
    console.log(
      size.error || size.data == null
        ? "Current database size unavailable. Estimated dictionary growth including indexes: about 100 MB."
        : `Current database size: ${size.data} bytes (${(size.data / 1024 ** 2).toFixed(1)} MiB).`,
    );
  };
  const write = async () => {
    for (let start = 0; start < rows.length; start += BATCH_SIZE) {
      const { error } = await admin
        .from("dict_entry")
        .upsert(rows.slice(start, start + BATCH_SIZE), { onConflict: "jmdict_seq" });
      if (error)
        throw new ImportError(
          `Dictionary upsert failed at entry ${start + 1}. Rerun the import to retry.`,
        );
    }
    const { error } = await admin.from("dict_import").upsert(
      {
        version: VERSION,
        sha256: SHA256,
        entry_count: rows.length,
      },
      { onConflict: "version" },
    );
    if (error)
      throw new ImportError(
        "Could not record the completed dictionary import. Rerun the import to retry.",
      );
    console.log(`Imported ${rows.length} JMdict entries.`);
  };

  if (production) {
    await runConfirmedProductionImport({
      plan,
      write,
      input: process.stdin,
      prompt: () => console.log('Type "import" and press Enter to write to production.'),
      abortMessage: "Production dictionary import aborted.",
    });
  } else {
    await plan();
    await write();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof ImportError
      ? error.message
      : "Dictionary import failed while preparing the archive or connecting to Supabase.",
  );
  process.exitCode = 1;
});
