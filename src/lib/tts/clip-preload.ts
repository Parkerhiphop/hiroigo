import { createAudioEntry, type AudioEntry, type AudioUrl } from "@/lib/tts/audio-url";

/**
 * Downloads saved TTS clips before they are needed, so pressing play on the
 * next review card does not wait for the network. Only existing clips are
 * fetched; nothing is synthesized. Object URLs are revoked on eviction.
 */

type ClipPreloaderDeps = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  max: number;
};

export type ClipPreloader = {
  preload(ids: readonly (string | null | undefined)[]): Promise<void>;
  /** The object URL of a downloaded clip, or null. Marks the clip as recently used. */
  urlFor(id: string): string | null;
  acquire(id: string): AudioUrl | null;
};

export function clipAudioPath(id: string): string {
  return `/api/tts/audio/${encodeURIComponent(id)}`;
}

export function createClipPreloader(deps: ClipPreloaderDeps): ClipPreloader {
  // Map order is the LRU order: the first key is the least recently used.
  const urls = new Map<string, AudioEntry>();
  const loading = new Map<string, Promise<void>>();

  function touch(id: string, entry: AudioEntry) {
    urls.delete(id);
    urls.set(id, entry);
    while (urls.size > deps.max) {
      const [oldest, evicted] = urls.entries().next().value!;
      urls.delete(oldest);
      evicted.evict();
    }
  }

  async function load(id: string) {
    try {
      const response = await deps.fetch(clipAudioPath(id), {
        credentials: "same-origin",
      });
      if (!response.ok) return;
      const blob = await response.blob();
      if (!blob.size) return;
      const entry = createAudioEntry(blob, deps);
      entry.retain();
      touch(id, entry);
    } catch {
      // Playback falls back to the network URL.
    } finally {
      loading.delete(id);
    }
  }

  function acquire(id: string) {
    const entry = urls.get(id);
    if (!entry) return null;
    touch(id, entry);
    return entry.acquire();
  }

  return {
    acquire,
    async preload(ids) {
      const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
      await Promise.all(
        wanted.map((id) => {
          if (urls.has(id)) return undefined;
          let pending = loading.get(id);
          if (!pending) {
            pending = Promise.resolve().then(() => load(id));
            loading.set(id, pending);
          }
          return pending;
        }),
      );
    },
    urlFor(id) {
      const lease = acquire(id);
      lease?.release();
      return lease?.url ?? null;
    },
  };
}

let shared: ClipPreloader | null = null;

/** The browser-wide preloader; null outside the browser. */
export function clipPreloader(): ClipPreloader | null {
  if (typeof window === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }
  shared ??= createClipPreloader({
    fetch: (url, init) => window.fetch(url, init),
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    max: 10,
  });
  return shared;
}
