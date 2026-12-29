import { serveStoredAudio, type AudioBucket } from "@/lib/tts/audio-object";
import { audioClipIdentity } from "@/lib/tts/audio-key";
import { DuplicateClipError } from "@/lib/tts/clip-error";
import { estimateGeminiTtsCost } from "@/lib/tts/cost";
import { capAllows, MAX_TTS_CHARS, SYNTHESIS_SPEED } from "@/lib/tts/limits";
import { audioCharCount, normalizeAudioText } from "@/lib/tts/normalize";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import {
  PCM_BYTES_PER_SECOND,
  PCM_CONTENT_TYPE,
  toStoredAudio,
  wrapPcmChunksAsWav,
} from "@/lib/tts/wav";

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

type ResolveInput = {
  userId: string;
  text: string;
  regenerate: boolean;
  provider: CloudTtsProvider | null;
  lookup: { voice: string; model: string };
  store: ClipStore;
  bucket: AudioBucket | null;
  cap: number;
  allowSynthesis?: boolean;
};

type ClipFailure = Extract<ResolveClipResult, { ok: false }>;
type Generation = {
  userId: string;
  normalized: string;
  chars: number;
  textHash: string;
  existing: ClipRecord | null;
  provider: CloudTtsProvider;
  store: ClipStore;
  bucket: AudioBucket;
};

async function prepareClip(
  input: ResolveInput,
): Promise<
  | ClipFailure
  | { ok: true; existing: ClipRecord; generation?: never }
  | { ok: true; generation: Generation; existing?: never }
> {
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
    return { ok: true, existing };
  }
  if (input.allowSynthesis === false) return { ok: false, error: "unavailable" };
  if (!input.provider) return { ok: false, error: "unavailable" };
  if (!input.bucket) return { ok: false, error: "storage" };

  const used = await input.store.charsUsedToday(input.userId);
  if (used == null || !capAllows(used, chars, input.cap)) {
    return { ok: false, error: "limited" };
  }

  return {
    ok: true,
    generation: {
      userId: input.userId,
      normalized,
      chars,
      textHash,
      existing,
      provider: input.provider,
      bucket: input.bucket,
      store: input.store,
    },
  };
}

export async function resolveClip(input: ResolveInput): Promise<ResolveClipResult> {
  const prepared = await prepareClip(input);
  if (!prepared.ok) return prepared;
  if (prepared.existing) return storedResult(prepared.existing, true, false);

  const stored = await synthesizeWhole(prepared.generation);
  if (!stored) return { ok: false, error: "provider" };
  return persistClip(prepared.generation, stored);
}

async function synthesizeWhole(generation: Generation) {
  try {
    return toStoredAudio(await generation.provider.synthesize(generation.normalized));
  } catch (error) {
    logError("TTS provider failed", error);
    return null;
  }
}

export async function resolveClipStream(
  input: ResolveInput,
  keepAlive: (job: Promise<void>) => void,
): Promise<ClipFailure | { ok: true; response: Response }> {
  const prepared = await prepareClip(input);
  if (!prepared.ok) return prepared;

  if (prepared.existing) {
    if (!input.bucket) return { ok: false, error: "storage" };
    try {
      const response = await serveStoredAudio(input.bucket, {
        key: prepared.existing.r2Key,
        userId: input.userId,
      });
      if (!response.ok) return { ok: false, error: "storage" };
      response.headers.set("cache-control", "no-store");
      response.headers.set("x-tts-synthesized", "false");
      return { ok: true, response };
    } catch (error) {
      logError("TTS audio get failed", error);
      return { ok: false, error: "storage" };
    }
  }

  const generation = prepared.generation;
  if (!generation.provider.synthesizeStream) {
    const stored = await synthesizeWhole(generation);
    if (!stored) return { ok: false, error: "provider" };
    // The media body can be sent even if its persistence fails.
    keepAlive(persistInBackground(generation, stored));
    return {
      ok: true,
      response: audioResponse(
        stored.bytes as Uint8Array<ArrayBuffer>,
        stored.contentType,
        stored.bytes.byteLength,
      ),
    };
  }

  let audio: AsyncGenerator<Uint8Array>;
  let first: Uint8Array;
  try {
    audio = generation.provider.synthesizeStream(generation.normalized);
    const chunk = await audio.next();
    if (chunk.done || !chunk.value.byteLength) throw new Error("empty audio");
    first = chunk.value;
  } catch (error) {
    logError("TTS provider failed", error);
    return { ok: false, error: "provider" };
  }

  // Cancellation only detaches the client. This pump owns the provider iterator
  // and keeps draining it even when the response is no longer being read.
  let client: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      client = controller;
    },
    cancel() {
      client = null;
    },
  });

  async function pump() {
    const chunks = [first];
    let length = first.byteLength;
    try {
      client?.enqueue(first);
      for await (const chunk of audio) {
        chunks.push(chunk);
        length += chunk.byteLength;
        client?.enqueue(chunk);
      }
    } catch (error) {
      client?.error(error);
      logError("TTS provider stream failed", error);
      await logUsage(generation, pcmDurationMs(length));
      return;
    }
    client?.close();
    await persistInBackground(generation, {
      bytes: wrapPcmChunksAsWav(chunks, length),
      durationMs: pcmDurationMs(length),
      contentType: "audio/wav",
      extension: "wav",
    });
  }

  keepAlive(pump().catch((error) => logError("TTS stream persistence failed", error)));
  return { ok: true, response: audioResponse(body, PCM_CONTENT_TYPE) };
}

function audioResponse(body: BodyInit, type: string, length?: number) {
  const headers = new Headers({
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-tts-synthesized": "true",
  });
  if (length !== undefined) headers.set("content-length", String(length));
  return new Response(body, { headers });
}

function pcmDurationMs(length: number) {
  return Math.round((length * 1000) / PCM_BYTES_PER_SECOND);
}

async function persistInBackground(
  generation: Generation,
  stored: ReturnType<typeof toStoredAudio>,
) {
  try {
    await persistClip(generation, stored);
  } catch (error) {
    logError("TTS stream persistence failed", error);
  }
}

async function logUsage(input: Generation, durationMs: number | null) {
  const cost =
    input.provider.id === "gemini"
      ? estimateGeminiTtsCost(input.chars, durationMs)
      : { inputTokens: input.chars, outputTokens: null, estCost: 0 };
  try {
    await input.store.logUsage({
      userId: input.userId,
      kind: "tts",
      provider: input.provider.id,
      model: input.provider.model,
      inputTokens: cost.inputTokens,
      outputTokens: cost.outputTokens,
      estCost: cost.estCost,
    });
  } catch (error) {
    logError("TTS usage write failed", error);
  }
}

async function persistClip(
  input: Generation,
  stored: ReturnType<typeof toStoredAudio>,
): Promise<ResolveClipResult> {
  const { normalized, textHash, existing } = input;
  await logUsage(input, stored.durationMs);
  const identity = await audioClipIdentity({
    userId: input.userId,
    text: normalized,
    voice: input.provider.voice,
    model: input.provider.model,
    speed: SYNTHESIS_SPEED,
    extension: stored.extension,
  });
  try {
    await input.bucket.put(identity.key, stored.bytes, {
      httpMetadata: { contentType: stored.contentType },
    });
  } catch (error) {
    logError("TTS audio put failed", error);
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
    logError("TTS clip write failed", error);
    return { ok: false, error: "storage" };
  }
}

function logError(message: string, error: unknown) {
  console.error(message, error instanceof Error ? error.message : "error");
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
