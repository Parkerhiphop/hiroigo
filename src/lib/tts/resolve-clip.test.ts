import { describe, expect, test } from "vitest";

import type { AudioBucket, StoredObject } from "@/lib/tts/audio-object";
import { DuplicateClipError } from "@/lib/tts/clip-error";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import {
  resolveClip,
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
