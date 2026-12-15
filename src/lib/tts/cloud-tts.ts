import { fallbackReason } from "@/lib/tts/fallback";
import { clipAudioPath, clipPreloader } from "@/lib/tts/clip-preload";
import type { TtsEngineStatus, TtsProvider, TtsSpeakOptions } from "@/lib/tts/types";
import { silentWavDataUri } from "@/lib/tts/wav";

type AudioLike = {
  src: string;
  playbackRate: number;
  onended: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  play: () => Promise<void>;
  pause: () => void;
};

type GenerateBody = {
  url?: string;
};

type Session = {
  token: number;
  audio: AudioLike | null;
  mode: "fetching" | "audio" | "browser";
  paused: boolean;
  handed: boolean;
  abort: AbortController;
};

const SILENT = silentWavDataUri();

/**
 * Stored AI audio first. `playbackRate` carries the speed control, so a
 * faster replay does not call the provider again. Browser speech is the
 * fallback and still receives `rate`.
 */
export function createCloudTts(
  browser: TtsProvider,
  deps: {
    fetchImpl?: typeof fetch;
    createAudio?: () => AudioLike;
    isOffline?: () => boolean;
    onStatus?: (status: TtsEngineStatus) => void;
    unlock?: boolean;
    /** A preloaded object URL for a saved clip, if one is ready. */
    clipUrl?: (id: string) => string | null;
  } = {},
): TtsProvider {
  const clipUrl = deps.clipUrl ?? ((id: string) => clipPreloader()?.urlFor(id) ?? null);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const isOffline = deps.isOffline ?? defaultOffline;
  let token = 0;
  let current: Session | null = null;
  let playbackRate = 1;

  function report(next: TtsEngineStatus) {
    deps.onStatus?.(next);
  }

  function fallBackToBrowser(
    session: Session,
    spoken: string,
    options: TtsSpeakOptions,
    reason: TtsEngineStatus["reason"],
  ) {
    if (session.token !== token || session.handed || !reason) return;
    session.handed = true;
    session.mode = "browser";
    report({ engine: "browser", reason });
    options.onfallback?.(reason);
    browser.speak(spoken, { ...options, rate: playbackRate });
    if (session.paused) browser.pause();
  }

  return {
    speak(text, options = {}) {
      const spoken = text.trim();
      const my = ++token;
      current?.abort.abort();
      current?.audio?.pause();
      browser.cancel();
      const session: Session = {
        token: my,
        audio: null,
        mode: "fetching",
        paused: false,
        handed: false,
        abort: new AbortController(),
      };
      current = session;
      playbackRate = options.rate && options.rate > 0 ? options.rate : 1;
      if (deps.unlock !== false) unlockAudio(deps.createAudio);
      if (!spoken) {
        options.onerror?.("empty");
        return;
      }
      if (isOffline()) {
        fallBackToBrowser(session, spoken, options, "offline");
        return;
      }
      void run(session, spoken, options);
    },
    pause() {
      if (!current) return;
      current.paused = true;
      if (current.mode === "browser") browser.pause();
      else current.audio?.pause();
    },
    resume() {
      if (!current) return;
      current.paused = false;
      if (current.mode === "browser") {
        browser.resume();
        return;
      }
      void current.audio?.play().catch(() => undefined);
    },
    cancel() {
      token += 1;
      current?.abort.abort();
      current?.audio?.pause();
      current = null;
      browser.cancel();
    },
    setPlaybackRate(rate: number) {
      if (rate > 0) playbackRate = rate;
      if (current?.audio) current.audio.playbackRate = playbackRate;
    },
    getVoices: () => browser.getVoices(),
    onVoicesChanged: (listener) => browser.onVoicesChanged(listener),
  };

  async function generatedUrl(
    session: Session,
    spoken: string,
    options: TtsSpeakOptions,
  ) {
    const response = await fetchImpl("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: spoken,
        regenerate: options.regenerate === true,
        ...(options.synthesize === false ? { synthesize: false } : {}),
      }),
      signal: session.abort.signal,
      redirect: "manual",
      cache: "no-store",
    });
    if (session.token !== token) return undefined;
    const redirected =
      response.type === "opaqueredirect" ||
      (response.status >= 300 && response.status < 400);
    if (!response.ok || redirected) {
      fallBackToBrowser(
        session,
        spoken,
        options,
        fallbackReason({
          offline: false,
          httpStatus: redirected ? 503 : response.status,
          networkError: false,
          unplayable: false,
        }),
      );
      return undefined;
    }
    const body = (await response.json()) as GenerateBody;
    return body.url;
  }

  async function run(session: Session, spoken: string, options: TtsSpeakOptions) {
    const engine = options.audioClipId ? "anki" : "ai";
    const playbackError = options.audioClipId ? "clip-unavailable" : "error";
    try {
      const url = options.audioClipId
        ? (clipUrl(options.audioClipId) ?? clipAudioPath(options.audioClipId))
        : await generatedUrl(session, spoken, options);
      if (session.token !== token) return;
      if (!url) {
        fallBackToBrowser(session, spoken, options, playbackError);
        return;
      }
      const audio = (deps.createAudio ?? defaultAudio)();
      session.audio = audio;
      session.mode = "audio";
      audio.src = url;
      audio.playbackRate = playbackRate;
      audio.onended = () => {
        if (session.token !== token) return;
        options.onend?.();
      };
      audio.onerror = () => {
        if (session.token !== token) return;
        fallBackToBrowser(session, spoken, options, playbackError);
      };
      if (session.paused) {
        report({ engine, reason: null });
        return;
      }
      try {
        await audio.play();
      } catch {
        if (session.token !== token) return;
        fallBackToBrowser(session, spoken, options, playbackError);
        return;
      }
      if (session.token !== token) return;
      report({ engine, reason: null });
    } catch {
      if (session.token !== token || session.abort.signal.aborted) return;
      fallBackToBrowser(session, spoken, options, playbackError);
    }
  }
}

function defaultOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function defaultAudio(): AudioLike {
  return new Audio() as AudioLike;
}

function unlockAudio(createAudio?: () => AudioLike) {
  if (createAudio || typeof Audio === "undefined") return;
  const primer = new Audio(SILENT);
  void primer.play().catch(() => undefined);
}
