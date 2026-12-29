import { describe, expect, test } from "vitest";

import type { AudioBucket, StoredObject } from "@/lib/tts/audio-object";
import { DuplicateClipError } from "@/lib/tts/clip-error";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import {
  resolveClip,
  resolveClipStream,
  type ClipRecord,
  type ClipStore,
  type UsageEvent,
} from "@/lib/tts/resolve-clip";
import { wrapPcmAsWav } from "@/lib/tts/wav";

const userId = "11111111-1111-1111-1111-111111111111";

describe("resolveClip", () => {
  test("generates once, replays the stored clip, and regenerates only when asked", async () => {
    let calls = 0;
    const provider: CloudTtsProvider = {
      id: "fake",
      model: "fake-wav",
      voice: "Kore",
      async synthesize() {
        calls += 1;
        return { bytes: wrapPcmAsWav(new Uint8Array(48)), mimeType: "audio/wav" };
      },
    };
    const store = memoryStore();
    const bucket = memoryBucket();
    const first = await resolveClip({
      userId,
      text: " Kafka を使う。 ",
      regenerate: false,
      provider,
      lookup: { voice: "Kore", model: "fake-wav" },
      store,
      bucket,
      cap: 100,
    });
    const second = await resolveClip({
      userId,
      text: "Kafka   を使う。",
      regenerate: false,
      provider,
      lookup: { voice: "Kore", model: "fake-wav" },
      store,
      bucket,
      cap: 100,
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.synthesized).toBe(true);
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.synthesized).toBe(false);
    expect(second.id).toBe(first.id);
    expect(calls).toBe(1);
    expect(store.usage).toHaveLength(1);
    expect(bucket.objects.size).toBe(1);

    const again = await resolveClip({
      userId,
      text: "Kafka を使う。",
      regenerate: true,
      provider,
      lookup: { voice: "Kore", model: "fake-wav" },
      store,
      bucket,
      cap: 100,
    });
    expect(again.ok && again.synthesized).toBe(true);
    expect(calls).toBe(2);
    expect(store.clips).toHaveLength(1);
  });

  test("does not call the provider when the cap is spent or the key is missing", async () => {
    let calls = 0;
    const provider: CloudTtsProvider = {
      id: "gemini",
      model: "gemini-3.8-flash-lite-tts",
      voice: "Kore",
      async synthesize() {
        calls += 1;
        return { bytes: wrapPcmAsWav(new Uint8Array(8)), mimeType: "audio/wav" };
      },
    };
    const limited = await resolveClip({
      userId,
      text: "あいう",
      regenerate: false,
      provider,
      lookup: { voice: provider.voice, model: provider.model },
      store: memoryStore(3),
      bucket: memoryBucket(),
      cap: 3,
    });
    const missing = await resolveClip({
      userId,
      text: "あいう",
      regenerate: false,
      provider: null,
      lookup: { voice: provider.voice, model: provider.model },
      store: memoryStore(),
      bucket: memoryBucket(),
      cap: 100,
    });
    expect(limited).toEqual({ ok: false, error: "limited" });
    expect(missing).toEqual({ ok: false, error: "unavailable" });
    expect(calls).toBe(0);
  });

  test("returns the stored clip when generation is unavailable", async () => {
    const store = memoryStore();
    store.clips.push({
      id: "clip-1",
      userId,
      text: "あ",
      textHash: (await resolveIdentity()).textHash,
      provider: "gemini",
      model: "gemini-3.8-flash-lite-tts",
      voice: "Kore",
      r2Key: `${userId}/abc.wav`,
      durationMs: 10,
      bytes: 44,
    });
    const result = await resolveClip({
      userId,
      text: "あ",
      regenerate: false,
      provider: null,
      lookup: { voice: "Kore", model: "gemini-3.8-flash-lite-tts" },
      store,
      bucket: null,
      cap: 100,
    });
    expect(result.ok && result.cached && result.url).toBeTruthy();
  });
});

async function resolveIdentity() {
  const { audioClipIdentity } = await import("@/lib/tts/audio-key");
  return audioClipIdentity({
    userId,
    text: "あ",
    voice: "Kore",
    model: "gemini-3.8-flash-lite-tts",
    extension: "wav",
  });
}

function memoryBucket(): AudioBucket & { objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    async get(key): Promise<StoredObject | null> {
      const bytes = objects.get(key);
      if (!bytes) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
        size: bytes.byteLength,
        httpMetadata: { contentType: "audio/wav" },
      };
    },
    async put(key, value) {
      objects.set(key, value);
    },
  };
}

function memoryStore(used = 0): ClipStore & { clips: ClipRecord[]; usage: UsageEvent[] } {
  const clips: ClipRecord[] = [];
  const usage: UsageEvent[] = [];
  let sequence = 0;
  return {
    clips,
    usage,
    async find(input) {
      return (
        clips.find(
          (clip) =>
            clip.userId === input.userId &&
            clip.textHash === input.textHash &&
            clip.voice === input.voice &&
            clip.model === input.model,
        ) ?? null
      );
    },
    async insert(clip) {
      if (
        clips.some(
          (row) =>
            row.userId === clip.userId &&
            row.textHash === clip.textHash &&
            row.voice === clip.voice &&
            row.model === clip.model,
        )
      ) {
        throw new DuplicateClipError();
      }
      sequence += 1;
      const row = { ...clip, id: `clip-${sequence}` };
      clips.push(row);
      return row;
    },
    async update(clip) {
      const index = clips.findIndex((row) => row.id === clip.id);
      if (index < 0) throw new Error("missing");
      clips[index] = clip;
      return clip;
    },
    async charsUsedToday() {
      return used + usage.reduce((sum, event) => sum + event.inputTokens, 0);
    },
    async listHashes(input) {
      return clips
        .filter(
          (clip) =>
            clip.userId === input.userId &&
            clip.voice === input.voice &&
            clip.model === input.model &&
            input.hashes.includes(clip.textHash),
        )
        .map((clip) => clip.textHash);
    },
    async logUsage(event) {
      usage.push(event);
    },
  };
}

function streamingFixture(cap = 100) {
  const store = memoryStore();
  const bucket = memoryBucket();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fail = false;
  let calls = 0;
  const jobs: Promise<void>[] = [];
  const provider: CloudTtsProvider = {
    id: "fake",
    model: "fake-wav",
    voice: "Kore",
    async synthesize() {
      throw new Error("unexpected unary call");
    },
    async *synthesizeStream() {
      calls++;
      if (fail) throw new Error("failed before audio");
      yield new Uint8Array(4800);
      await gate;
      if (fail) throw new Error("failed mid-stream");
      yield new Uint8Array(4800);
    },
  };
  return {
    input: {
      userId,
      text: "日本語",
      regenerate: false,
      provider,
      lookup: provider,
      store,
      bucket,
      cap,
    },
    jobs,
    release,
    calls: () => calls,
    fail: () => {
      fail = true;
    },
    keepAlive: (job: Promise<void>) => {
      jobs.push(job);
    },
  };
}

test("streaming returns audio early, persists once and serves the same stored clip", async () => {
  const f = streamingFixture();
  const result = await resolveClipStream(f.input, f.keepAlive);
  if (!result.ok) throw new Error(result.error);
  const response = result.response;
  expect(response.headers.get("content-type")).toBe("audio/l16; rate=24000; channels=1");
  expect(response.headers.get("x-tts-synthesized")).toBe("true");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  const reader = response.body!.getReader();
  expect((await reader.read()).value?.byteLength).toBe(4800);
  expect(f.input.store.usage).toHaveLength(0);
  f.release();
  await reader.read();
  expect((await reader.read()).done).toBe(true);
  expect(f.jobs).toHaveLength(1);
  await Promise.all(f.jobs);
  expect(f.input.store.usage).toHaveLength(1);
  expect(f.input.store.clips).toHaveLength(1);
  expect(f.input.bucket.objects.size).toBe(1);

  const stored = await resolveClipStream(f.input, f.keepAlive);
  if (!stored.ok) throw new Error(stored.error);
  expect(stored.response.headers.get("x-tts-synthesized")).toBe("false");
  expect(stored.response.headers.get("content-type")).toBe("audio/wav");
  expect((await stored.response.arrayBuffer()).byteLength).toBe(9644);
  f.input.bucket.objects.clear();
  expect(await resolveClipStream(f.input, f.keepAlive)).toEqual({
    ok: false,
    error: "storage",
  });
  expect(f.calls()).toBe(1);
});

test("continues generation and persistence after the client cancels", async () => {
  const f = streamingFixture();
  const result = await resolveClipStream(f.input, f.keepAlive);
  if (!result.ok) throw new Error(result.error);
  await result.response.body!.cancel();
  f.release();
  await Promise.all(f.jobs);
  expect(f.input.store.usage).toHaveLength(1);
  expect(f.input.store.clips).toHaveLength(1);
  expect(f.input.bucket.objects.size).toBe(1);
});

test("errors before audio and honors the cap", async () => {
  const capped = streamingFixture(0);
  expect(await resolveClipStream(capped.input, capped.keepAlive)).toEqual({
    ok: false,
    error: "limited",
  });
  expect(capped.calls()).toBe(0);
  const failed = streamingFixture();
  failed.fail();
  expect(await resolveClipStream(failed.input, failed.keepAlive)).toEqual({
    ok: false,
    error: "provider",
  });
  expect(failed.input.store.usage).toHaveLength(0);
});

test("errors mid-stream, bills partial audio once and writes no clip", async () => {
  const f = streamingFixture();
  f.input.provider = { ...f.input.provider, id: "gemini" };
  const result = await resolveClipStream(f.input, f.keepAlive);
  if (!result.ok) throw new Error(result.error);
  const reader = result.response.body!.getReader();
  await reader.read();
  f.fail();
  f.release();
  await expect(reader.read()).rejects.toThrow();
  await Promise.all(f.jobs);
  expect(f.input.store.usage).toEqual([expect.objectContaining({ outputTokens: 3 })]);
  expect(f.input.store.clips).toHaveLength(0);
  expect(f.input.bucket.objects.size).toBe(0);
});

test("streams unary-only provider bytes even if persistence fails", async () => {
  const f = streamingFixture();
  const bytes = Uint8Array.of(0x49, 0x44, 0x33, 0, 0);
  f.input.provider = {
    ...f.input.provider,
    id: "chirp3",
    synthesizeStream: undefined,
    async synthesize() {
      return { bytes, mimeType: "audio/mpeg" };
    },
  };
  f.input.bucket.put = async () => {
    throw new Error("storage offline");
  };
  const result = await resolveClipStream(f.input, f.keepAlive);
  if (!result.ok) throw new Error(result.error);
  expect(result.response.headers.get("content-type")).toBe("audio/mpeg");
  expect(new Uint8Array(await result.response.arrayBuffer())).toEqual(bytes);
  await Promise.all(f.jobs);
  expect(f.input.store.usage).toHaveLength(1);
  expect(f.input.store.clips).toHaveLength(0);
});

test("rejects another user's stored key without reading or generating audio", async () => {
  const f = streamingFixture();
  const first = await resolveClipStream(f.input, f.keepAlive);
  if (!first.ok) throw new Error(first.error);
  f.release();
  await Promise.all(f.jobs);
  f.input.store.clips[0].r2Key = "other-user/clip.wav";
  f.input.bucket.get = async () => {
    throw new Error("should not read");
  };
  expect(await resolveClipStream(f.input, f.keepAlive)).toEqual({
    ok: false,
    error: "storage",
  });
  expect(f.calls()).toBe(1);
});
