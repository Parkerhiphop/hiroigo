import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { createZstdDecompress, zstdDecompressSync } from "node:zlib";
import { protobufFields } from "./protobuf.ts";

const COLLECTIONS = {
  1: "collection.anki2",
  2: "collection.anki21",
  3: "collection.anki21b",
} as const;

type PackageVersion = keyof typeof COLLECTIONS;

export type AnkiPackage = {
  db: DatabaseSync;
  readMediaFile(name: string): Buffer | null;
  version: PackageVersion;
  media: { name: string; size: number | null; extension: string }[];
};

function unzipOptions() {
  return { env: { ...process.env, UNZIP: "", UNZIPOPT: "", LC_ALL: "C" } };
}

function readDirectory(path: string) {
  const listing = execFileSync("unzip", ["-l", "-qq", path], {
    ...unzipOptions(),
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const members = new Map<string, number>();
  for (const row of listing.split("\n")) {
    const match =
      /^\s*(\d+)\s+\S+\s+\S+\s+(meta|media|collection\.anki(?:2|21|21b)|\d+)$/.exec(row);
    if (!match) continue;
    const [, size, name] = match;
    if (members.has(name)) throw new Error("Duplicate Anki ZIP member");
    members.set(name, Number(size));
  }
  return members;
}

function readMember(path: string, member: string) {
  return execFileSync("unzip", ["-p", path, member], {
    ...unzipOptions(),
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function readVersion(path: string, members: Map<string, number>): PackageVersion {
  if (!members.has("meta")) return members.has(COLLECTIONS[2]) ? 2 : 1;
  const version = [...protobufFields(readMember(path, "meta"))].findLast(
    (field) => field.number === 1 && field.wire === 0,
  )?.value;
  if (version === 1 || version === 2 || version === 3) return version;
  throw new Error("Unsupported Anki package metadata version");
}

function mediaFile(name: string, size: number | null, member: string) {
  return { name, size, member, extension: extname(name).slice(1).toLowerCase() };
}

function readMedia(path: string, version: PackageVersion, members: Map<string, number>) {
  if (!members.has("media")) return [];
  const bytes = readMember(path, "media");
  if (version !== 3) {
    const entries: Record<string, unknown> = JSON.parse(bytes.toString("utf8"));
    return Object.entries(entries).map(([index, name]) => {
      if (typeof name !== "string") throw new Error("Invalid Anki media filename");
      if (!/^\d+$/.test(index)) throw new Error("Invalid Anki media index");
      return mediaFile(name, members.get(index) ?? null, index);
    });
  }

  const files = [];
  for (const field of protobufFields(
    zstdDecompressSync(bytes, { maxOutputLength: 64 << 20 }),
  )) {
    if (field.number !== 1 || !Buffer.isBuffer(field.value)) continue;
    let name = "";
    let size = 0;
    for (const entry of protobufFields(field.value)) {
      if (entry.number === 1 && entry.wire === 2 && Buffer.isBuffer(entry.value)) {
        name = entry.value.toString("utf8");
      }
      if (entry.number === 2 && entry.wire === 0) size = entry.value;
    }
    if (!name) throw new Error("Invalid Anki media filename");
    files.push(mediaFile(name, size, String(files.length)));
  }
  return files;
}

async function extractCollection(path: string, version: PackageVersion, target: string) {
  const child = spawn("unzip", ["-p", path, COLLECTIONS[version]], {
    ...unzipOptions(),
    stdio: ["ignore", "pipe", "ignore"],
  });
  const closed = once(child, "close");
  const output = createWriteStream(target, { flags: "wx" });
  const streamed =
    version === 3
      ? pipeline(child.stdout, createZstdDecompress(), output)
      : pipeline(child.stdout, output);

  try {
    const [[status]] = await Promise.all([closed, streamed]);
    if (status !== 0) throw new Error("Unable to extract Anki collection");
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await Promise.allSettled([closed, streamed]);
  }
}

/** Open an isolated read-only SQLite snapshot for the lifetime of the callback. */
export async function withAnkiPackage<T>(
  filename: string,
  analyze: (pkg: AnkiPackage) => T | Promise<T>,
): Promise<T> {
  const path = resolve(filename);
  const members = readDirectory(path);
  const version = readVersion(path, members);
  if (!members.has(COLLECTIONS[version])) {
    throw new Error(`Missing Anki ZIP member ${COLLECTIONS[version]}`);
  }
  const media = readMedia(path, version, members);
  const mediaMembers = new Map(media.map((file) => [file.name, file.member]));
  const temp = await mkdtemp(join(tmpdir(), "hiroigo-anki-"));
  try {
    const target = join(temp, "collection.sqlite");
    await extractCollection(path, version, target);
    const db = new DatabaseSync(target, { readOnly: true });
    try {
      return await analyze({
        db,
        version,
        media: media.map(({ name, size, extension }) => ({ name, size, extension })),
        readMediaFile(name) {
          const member = mediaMembers.get(name);
          if (member === undefined || !members.has(member)) return null;
          const bytes = readMember(path, member);
          return version === 3
            ? zstdDecompressSync(bytes, { maxOutputLength: 64 << 20 })
            : bytes;
        },
      });
    } finally {
      db.close();
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
