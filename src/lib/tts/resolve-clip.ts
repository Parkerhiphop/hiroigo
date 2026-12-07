import type { AudioBucket } from "@/lib/tts/audio-object";
import { audioClipIdentity } from "@/lib/tts/audio-key";
import { DuplicateClipError } from "@/lib/tts/clip-error";
import { estimateGeminiTtsCost } from "@/lib/tts/cost";
import { capAllows, MAX_TTS_CHARS, SYNTHESIS_SPEED } from "@/lib/tts/limits";
import { audioCharCount, normalizeAudioText } from "@/lib/tts/normalize";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import { toStoredAudio } from "@/lib/tts/wav";

export type ClipRecord = {
  id: string;
  userId: string;
  text: string;
  textHash: string;
  provider: string;
  model: string;
  voice: string;
  r2Key: string;
  durationMs: number | null;
  bytes: number;
};

export type UsageEvent = {
  userId: string;
  kind: "tts";
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number | null;
  estCost: number;
};

export interface ClipStore {
  find(input: {
    userId: string;
    textHash: string;
    voice: string;
    model: string;
  }): Promise<ClipRecord | null>;
  insert(clip: Omit<ClipRecord, "id">): Promise<ClipRecord>;
  update(clip: ClipRecord): Promise<ClipRecord>;
  charsUsedToday(userId: string): Promise<number | null>;
  listHashes(input: {
    userId: string;
    voice: string;
    model: string;
    hashes: string[];
  }): Promise<string[]>;
  logUsage(event: UsageEvent): Promise<void>;
}

export type ResolveClipResult =
  | {
      ok: true;
      id: string;
      url: string;
      cached: boolean;
      synthesized: boolean;
      contentType: string;
    }
  | { ok: false; error: "invalid" | "unavailable" | "limited" | "storage" | "provider" };

export async function resolveClip(input: {
  userId: string;
  text: string;
  regenerate: boolean;
  provider: CloudTtsProvider | null;
  lookup: { voice: string; model: string };
  store: ClipStore;
  bucket: AudioBucket | null;
  cap: number;
  allowSynthesis?: boolean;
}): Promise<ResolveClipResult> {
  const normalized = normalizeAudioText(input.text);
  const chars = audioCharCount(normalized);
  if (!normalized || chars > MAX_TTS_CHARS) return { ok: false, error: "invalid" };

  const voice = input.provider?.voice ?? input.lookup.voice;
  const model = input.provider?.model ?? input.lookup.model;
  const textHash = (
    await audioClipIdentity({
      userId: input.userId,
      text: normalized,
      voice,
      model,
      extension: "wav",
    })
  ).textHash;

  const existing = await input.store.find({
    userId: input.userId,
    textHash,
    voice,
    model,
  });
  if (existing && !input.regenerate) {
    return storedResult(existing, true, false);
  }
  if (input.allowSynthesis === false) return { ok: false, error: "unavailable" };
  if (!input.provider) return { ok: false, error: "unavailable" };
  if (!input.bucket) return { ok: false, error: "storage" };

  const used = await input.store.charsUsedToday(input.userId);
  if (used == null || !capAllows(used, chars, input.cap)) {
    return { ok: false, error: "limited" };
  }

  let synthesized;
  try {
    synthesized = await input.provider.synthesize(normalized);
  } catch (error) {
    console.error(
      "TTS provider failed",
      error instanceof Error ? error.message : "error",
    );
    return { ok: false, error: "provider" };
  }

  let stored;
  try {
    stored = toStoredAudio(synthesized);
  } catch (error) {
    console.error(
      "TTS audio was empty",
      error instanceof Error ? error.message : "error",
    );
    return { ok: false, error: "provider" };
  }

  const identity = await audioClipIdentity({
    userId: input.userId,
    text: normalized,
    voice: input.provider.voice,
    model: input.provider.model,
    speed: SYNTHESIS_SPEED,
    extension: stored.extension,
  });
  const cost =
    input.provider.id === "gemini"
      ? estimateGeminiTtsCost(chars, stored.durationMs)
      : { inputTokens: chars, outputTokens: null, estCost: 0 };
  await input.store.logUsage({
    userId: input.userId,
    kind: "tts",
    provider: input.provider.id,
    model: input.provider.model,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    estCost: cost.estCost,
  });

  try {
    await input.bucket.put(identity.key, stored.bytes, {
      httpMetadata: { contentType: stored.contentType },
    });
  } catch (error) {
    console.error(
      "TTS audio put failed",
      error instanceof Error ? error.message : "error",
    );
    return { ok: false, error: "storage" };
  }

  try {
    const record = existing
      ? await input.store.update({
          ...existing,
          text: normalized,
          textHash,
          provider: input.provider.id,
          model: input.provider.model,
          voice: input.provider.voice,
          r2Key: identity.key,
          durationMs: stored.durationMs,
          bytes: stored.bytes.byteLength,
        })
      : await input.store.insert({
          userId: input.userId,
          text: normalized,
          textHash,
          provider: input.provider.id,
          model: input.provider.model,
          voice: input.provider.voice,
          r2Key: identity.key,
          durationMs: stored.durationMs,
          bytes: stored.bytes.byteLength,
        });
    return {
      ok: true,
      id: record.id,
      url: clipUrl(record.id),
      cached: false,
      synthesized: true,
      contentType: stored.contentType,
    };
  } catch (error) {
    if (error instanceof DuplicateClipError) {
      const winner = await input.store.find({
        userId: input.userId,
        textHash,
        voice: input.provider.voice,
        model: input.provider.model,
      });
      if (winner) return storedResult(winner, true, true);
    }
    console.error(
      "TTS clip write failed",
      error instanceof Error ? error.message : "error",
    );
    return { ok: false, error: "storage" };
  }
}

function storedResult(
  record: ClipRecord,
  cached: boolean,
  synthesized: boolean,
): ResolveClipResult {
  return {
    ok: true,
    id: record.id,
    url: clipUrl(record.id),
    cached,
    synthesized,
    contentType: record.r2Key.endsWith(".mp3") ? "audio/mpeg" : "audio/wav",
  };
}

export function clipUrl(id: string): string {
  return `/api/tts/audio/${id}`;
}
