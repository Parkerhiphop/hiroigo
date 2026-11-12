import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { unstable_dev, type Unstable_DevWorker } from "wrangler";

import { createFileBucket } from "@/lib/tts/audio-bucket";
import { ownedObjectKey, serveStoredAudio } from "@/lib/tts/audio-object";
import { wrapPcmAsWav } from "@/lib/tts/wav";

describe("owned audio objects", () => {
  test("refuses another user's key before touching storage", async () => {
    expect(ownedObjectKey("user-a", "user-a/clip.wav")).toBe(true);
    expect(ownedObjectKey("user-a", "user-b/clip.wav")).toBe(false);
    expect(ownedObjectKey("user-a", "user-a/../user-b/clip.wav")).toBe(false);
    const bucket = {
      async get() {
        throw new Error("should not read");
      },
      async put() {
        throw new Error("should not write");
      },
    };
    const response = await serveStoredAudio(bucket, {
      key: "user-b/clip.wav",
      userId: "user-a",
    });
    expect(response.status).toBe(404);
  });

  test("round-trips a clip through the local file bucket", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "hiroigo-audio-"));
    try {
      const bucket = createFileBucket(root);
      const wav = wrapPcmAsWav(new Uint8Array([0, 1, 2, 3]));
      await bucket.put("user-a/clip.wav", wav, {
        httpMetadata: { contentType: "audio/wav" },
      });
      const stored = await bucket.get("user-a/clip.wav");
      expect(stored?.httpMetadata?.contentType).toBe("audio/wav");
      expect(new Uint8Array(await new Response(stored?.body).arrayBuffer())).toEqual(wav);
      expect(await bucket.get("user-a/../secret.wav")).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("miniflare R2 route", () => {
  let worker: Unstable_DevWorker;

  beforeAll(async () => {
    worker = await unstable_dev(
      path.join(process.cwd(), "src/lib/tts/audio-object-worker.ts"),
      {
        config: path.join(process.cwd(), "src/lib/tts/wrangler.audio-test.jsonc"),
        local: true,
        persist: false,
        logLevel: "error",
        ip: "127.0.0.1",
        envFiles: [],
        compatibilityDate: "2026-11-03",
        experimental: {
          disableExperimentalWarning: true,
          forceLocal: true,
          disableDevRegistry: true,
        },
        r2: [{ binding: "AUDIO", bucket_name: "hiroigo-audio" }],
      },
    );
  }, 60_000);

  afterAll(async () => {
    await worker?.stop();
  });

  test("serves an object only to the user prefix that owns it", async () => {
    const bytes = wrapPcmAsWav(new Uint8Array([9, 8, 7, 6]));
    const put = await worker.fetch("http://example.com/?key=user-a/clip.wav", {
      method: "PUT",
      body: bytes,
      headers: { "content-type": "audio/wav" },
    });
    expect(put.status).toBe(204);

    const owner = await worker.fetch("http://example.com/?key=user-a/clip.wav", {
      headers: { "x-user-id": "user-a" },
    });
    expect(owner.status).toBe(200);
    expect(owner.headers.get("content-type")).toContain("audio/wav");
    expect(new Uint8Array(await owner.arrayBuffer())).toEqual(bytes);

    const other = await worker.fetch("http://example.com/?key=user-a/clip.wav", {
      headers: { "x-user-id": "user-b" },
    });
    expect(other.status).toBe(404);

    const missing = await worker.fetch("http://example.com/?key=user-a/missing.wav", {
      headers: { "x-user-id": "user-a" },
    });
    expect(missing.status).toBe(404);
  }, 30_000);
});
