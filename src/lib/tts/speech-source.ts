import { createAudioEntry, type AudioEntry, type ObjectUrls } from "@/lib/tts/audio-url";
import { normalizeAudioText } from "@/lib/tts/normalize";
import { wrapPcmChunksAsWav } from "@/lib/tts/wav";
import { createWavReader } from "@/lib/tts/wav-stream";

type LoadOptions = { synthesize?: boolean; regenerate?: boolean };
type Load = {
  chunks: () => AsyncGenerator<Uint8Array>;
  done: Promise<AudioEntry>;
};

export class SpeechLoadError extends Error {
  constructor(readonly status: number) {
    super(`TTS request failed: ${status}`);
  }
}

export function createSpeechSource(
  deps: ObjectUrls & { fetchImpl: typeof fetch; maxEntries?: number; maxBytes?: number },
) {
  const maxEntries = deps.maxEntries ?? 20;
  const maxBytes = deps.maxBytes ?? 30_000_000;
  const cache = new Map<string, AudioEntry>();
  const inflight = new Map<
    string,
    {
      loads: Map<number, { synthesize: boolean; load: Load }>;
      latestSuccess: number;
    }
  >();
  let cacheBytes = 0;
  let sequence = 0;

  function drop(key: string) {
    const entry = cache.get(key);
    if (!entry) return;
    cache.delete(key);
    cacheBytes -= entry.size;
    entry.evict();
  }

  function cached(text: string) {
    const key = normalizeAudioText(text);
    const entry = cache.get(key);
    if (entry) {
      cache.delete(key);
      cache.set(key, entry);
    }
    return entry;
  }

  return {
    cached,
    invalidate(text: string, entry: AudioEntry) {
      const key = normalizeAudioText(text);
      if (cache.get(key) === entry) drop(key);
    },
    load(text: string, options: LoadOptions = {}): Load {
      const key = normalizeAudioText(text);
      const synthesize = options.synthesize !== false;
      const state = inflight.get(key) ?? { loads: new Map(), latestSuccess: 0 };
      if (!options.regenerate) {
        let existing: Load | undefined;
        for (const pending of state.loads.values()) {
          if (pending.synthesize === synthesize) existing = pending.load;
        }
        if (existing) return existing;
      }

      const order = ++sequence;
      inflight.set(key, state);
      const chunks: Uint8Array[] = [];
      let available = notification();
      function publish(chunk: Uint8Array) {
        chunks.push(chunk);
        const previous = available;
        available = notification();
        previous.notify();
      }
      let complete = false;
      const done = download(deps.fetchImpl, key, options, publish)
        .then((blob) => {
          const entry = createAudioEntry(blob, deps);
          if (order > state.latestSuccess) {
            state.latestSuccess = order;
            drop(key);
            if (entry.size <= maxBytes && maxEntries > 0) {
              entry.retain();
              cache.set(key, entry);
              cacheBytes += entry.size;
              while (cache.size > maxEntries || cacheBytes > maxBytes) {
                drop(cache.keys().next().value!);
              }
            }
          }
          return entry;
        })
        .finally(() => {
          complete = true;
          available.notify();
          state.loads.delete(order);
          if (!state.loads.size) inflight.delete(key);
        });
      // Playback can stop or join the load later. Always handle a background rejection.
      void done.catch(() => undefined);

      const load: Load = {
        done,
        async *chunks() {
          let cursor = 0;
          while (true) {
            while (cursor < chunks.length) yield chunks[cursor++];
            if (complete) break;
            await available.promise;
          }
          await done;
        },
      };
      state.loads.set(order, { synthesize, load });
      return load;
    },
  };
}

function notification() {
  let notify!: () => void;
  const promise = new Promise<void>((resolve) => {
    notify = resolve;
  });
  return { promise, notify };
}

async function download(
  fetchImpl: typeof fetch,
  text: string,
  options: LoadOptions,
  publish: (chunk: Uint8Array) => void,
) {
  const response = await fetchImpl("/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text,
      regenerate: options.regenerate === true,
      ...(options.synthesize === false ? { synthesize: false } : {}),
      stream: true,
    }),
    redirect: "manual",
    cache: "no-store",
  });
  if (
    response.type === "opaqueredirect" ||
    (response.status >= 300 && response.status < 400)
  ) {
    throw new SpeechLoadError(503);
  }
  if (!response.ok) throw new SpeechLoadError(response.status);
  const type =
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!response.body || !type.startsWith("audio/")) throw new Error("Missing audio");
  const pcm = type === "audio/l16";
  const wav = type === "audio/wav" || type === "audio/x-wav" ? createWavReader() : null;
  const expectedBytes = response.headers.get("content-length");
  let length = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value.length) continue;
      chunks.push(value);
      length += value.byteLength;
      const samples = pcm ? value : wav?.read(value);
      if (samples?.length) publish(samples);
    }
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (
    !length ||
    (expectedBytes !== null && length !== Number(expectedBytes)) ||
    (pcm && length % 2)
  ) {
    throw new Error("Incomplete audio");
  }
  return pcm
    ? new Blob([wrapPcmChunksAsWav(chunks, length)], { type: "audio/wav" })
    : new Blob(chunks, { type });
}
