import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";

import type { AudioBucket } from "./audio-object.ts";
import { isMp3, isWav } from "./wav.ts";

/**
 * `cloudflare:workers` exists in the Worker and not under `next dev`.
 * The specifier stays inside `Function` so the Next bundler does not try to
 * resolve it while the dev server is running Playwright.
 */
export async function openAudioBucket(): Promise<AudioBucket | null> {
  const remote = await loadWorkerBucket();
  if (remote) return remote;
  if (process.env.NODE_ENV === "production") return null;
  return createFileBucket(localAudioDir());
}

export function localAudioDir(): string {
  return process.env.TTS_AUDIO_DIR || path.join(os.tmpdir(), "hiroigo-audio");
}

export function createFileBucket(root: string): AudioBucket {
  const directory = path.resolve(root);
  return {
    async get(key) {
      const file = resolveInside(directory, key);
      if (!file) return null;
      try {
        const bytes = new Uint8Array(await readFile(file));
        return {
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(bytes);
              controller.close();
            },
          }),
          size: bytes.byteLength,
          httpMetadata: { contentType: sniffContentType(bytes) },
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async put(key, value) {
      const file = resolveInside(directory, key);
      if (!file) throw new Error("invalid audio key");
      await mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, value, { flag: "wx", mode: 0o600 });
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  };
}

async function loadWorkerBucket(): Promise<AudioBucket | null> {
  try {
    const load = new Function("return import('cloudflare:workers')") as () => Promise<{
      env?: { AUDIO?: AudioBucket };
    }>;
    const mod = await load();
    const bucket = mod.env?.AUDIO;
    if (!bucket || typeof bucket.get !== "function" || typeof bucket.put !== "function") {
      return null;
    }
    return bucket;
  } catch {
    return null;
  }
}

function resolveInside(root: string, key: string): string | null {
  if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\"))
    return null;
  const file = path.resolve(root, key);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return null;
  return file;
}

function sniffContentType(bytes: Uint8Array): string {
  if (isWav(bytes)) return "audio/wav";
  if (isMp3(bytes)) return "audio/mpeg";
  return "application/octet-stream";
}
