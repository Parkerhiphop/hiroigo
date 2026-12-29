import type { AudioEntry, AudioUrl } from "@/lib/tts/audio-url";
import { clipAudioPath, clipPreloader } from "@/lib/tts/clip-preload";
import { fallbackReason } from "@/lib/tts/fallback";
import { createSpeechSource, SpeechLoadError } from "@/lib/tts/speech-source";
import { createStreamingPlayer } from "@/lib/tts/streaming-player";
import type {
  TtsEngineStatus,
  TtsFallbackReason,
  TtsProvider,
  TtsSpeakOptions,
} from "@/lib/tts/types";
import { PCM_SAMPLE_RATE, silentWavDataUri } from "@/lib/tts/wav";

type AudioLike = {
  src: string;
  currentTime: number;
  playbackRate: number;
  onended: ((event: Event) => void) | null;
  onerror: OnErrorEventHandler;
  play: () => Promise<void>;
  pause: () => void;
};

type Session = {
  text: string;
  options: TtsSpeakOptions;
  paused: boolean;
  started: boolean;
  ended: boolean;
  browser: boolean;
  audio?: AudioLike;
  playAttempt?: symbol;
  releaseUrl?: () => void;
  progressive?: ReturnType<typeof createStreamingPlayer>;
  downloaded?: AudioEntry;
};

const SILENT = silentWavDataUri();

export function createCloudTts(
  browser: TtsProvider,
  deps: {
    fetchImpl?: typeof fetch;
    createAudio?: () => AudioLike;
    createContext?: () => AudioContext | undefined;
    isOffline?: () => boolean;
    onStatus?: (status: TtsEngineStatus) => void;
    unlock?: boolean;
    clipUrl?: (id: string) => string | null;
  } = {},
): TtsProvider {
  const isOffline = deps.isOffline ?? defaultOffline;
  const source = createSpeechSource({
    fetchImpl: deps.fetchImpl ?? ((...args) => fetch(...args)),
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
  });
  let context: AudioContext | undefined;
  let current: Session | null = null;
  let playbackRate = 1;

  function stopAudio(session: Session) {
    session.progressive?.cancel();
    session.progressive = undefined;
    if (session.audio) {
      session.audio.onended = null;
      session.audio.onerror = null;
      session.audio.pause();
      session.audio = undefined;
    }
    session.playAttempt = undefined;
    session.releaseUrl?.();
    session.releaseUrl = undefined;
    session.downloaded = undefined;
  }

  function active(session: Session) {
    return current === session && !session.browser && !session.ended;
  }

  function fallBack(session: Session, reason: TtsFallbackReason) {
    if (!active(session)) return;
    stopAudio(session);
    session.browser = true;
    deps.onStatus?.({ engine: "browser", reason });
    session.options.onfallback?.(reason);
    if (current !== session) return;
    browser.speak(session.text, {
      ...session.options,
      rate: playbackRate,
      onstart: undefined,
    });
    if (session.paused) browser.pause();
  }

  function started(session: Session) {
    if (!active(session) || session.started) return;
    session.started = true;
    const engine = session.options.audioClipId ? "anki" : "ai";
    deps.onStatus?.({ engine, reason: null });
    if (engine === "ai") session.options.onstart?.();
  }

  function ended(session: Session) {
    if (!active(session)) return;
    session.ended = true;
    session.releaseUrl?.();
    session.releaseUrl = undefined;
    session.downloaded = undefined;
    session.options.onend?.();
  }

  function playbackError(session: Session): TtsFallbackReason {
    return session.options.audioClipId ? "clip-unavailable" : "error";
  }

  async function playMedia(session: Session, audio: AudioLike) {
    const attempt = Symbol();
    session.playAttempt = attempt;
    try {
      await audio.play();
      if (session.playAttempt === attempt) started(session);
    } catch {
      if (session.playAttempt === attempt) fallBack(session, playbackError(session));
    }
  }

  function playFromUrl(
    session: Session,
    lease: AudioUrl,
    position = 0,
    entry?: AudioEntry,
  ) {
    stopAudio(session);
    session.releaseUrl = lease.release;
    const audio = (deps.createAudio ?? (() => new Audio()))();
    session.audio = audio;
    audio.onended = () => {
      if (session.audio === audio) ended(session);
    };
    audio.onerror = () => {
      if (session.audio !== audio || !active(session)) return;
      if (entry) source.invalidate(session.text, entry);
      fallBack(session, playbackError(session));
    };
    audio.src = lease.url;
    audio.playbackRate = playbackRate;
    if (position > 0) audio.currentTime = position;
    if (!session.paused) void playMedia(session, audio);
  }

  async function runLinkedClip(session: Session, id: string) {
    const preloader = clipPreloader();
    const preloaded = deps.clipUrl?.(id);
    let lease = preloaded ? { url: preloaded, release() {} } : preloader?.acquire(id);
    if (!lease && preloader) {
      await preloader.preload([id]);
      if (!active(session)) return;
      lease = preloader.acquire(id);
    }
    if (!active(session)) {
      lease?.release();
      return;
    }
    playFromUrl(session, lease ?? { url: clipAudioPath(id), release() {} });
  }

  function prepareProgressive(session: Session): Promise<boolean> {
    try {
      context ??= (deps.createContext ?? defaultContext)();
      if (!context) return Promise.resolve(false);
      const audioContext = context;
      // Request resume on the user's call stack, before any network or playback setup.
      const resumed = audioContext.resume();
      session.progressive = createStreamingPlayer(audioContext, {
        onstart: () => started(session),
        onend: () => ended(session),
      });
      return resumed.then(
        () => audioContext.state === "running" || session.paused,
        () => false,
      );
    } catch {
      return Promise.resolve(false);
    }
  }

  async function runSpeech(session: Session, cachedEntry?: AudioEntry) {
    if (cachedEntry) {
      playFromUrl(session, cachedEntry.acquire(), 0, cachedEntry);
      return;
    }

    const ready = playbackRate === 1 ? prepareProgressive(session) : null;
    const load = source.load(session.text, session.options);
    let hasPcm = false;
    if (ready && (await Promise.race([ready, load.done.then(() => false)]))) {
      for await (const chunk of load.chunks()) {
        if (!active(session)) return;
        if (!session.started && playbackRate !== 1) break;
        hasPcm = true;
        session.progressive?.append(chunk);
      }
    }
    const entry = await load.done;
    if (!active(session)) return;
    const player = session.progressive;
    if (
      player &&
      hasPcm &&
      playbackRate === 1 &&
      (session.paused || context?.state === "running")
    ) {
      session.downloaded = entry;
      player.finish();
    } else {
      playFromUrl(session, entry.acquire(), player?.position() ?? 0, entry);
    }
  }

  return {
    speak(text, options = {}) {
      const spoken = text.trim();
      if (current) stopAudio(current);
      browser.cancel();
      const session: Session = {
        text: spoken,
        options,
        paused: false,
        started: false,
        ended: false,
        browser: false,
      };
      current = session;
      playbackRate = options.rate && options.rate > 0 ? options.rate : 1;
      if (!spoken) {
        options.onerror?.("empty");
        return;
      }
      if (isOffline()) {
        fallBack(session, "offline");
        return;
      }
      setAudioSession();
      if (deps.unlock !== false) unlockAudio(deps.createAudio);

      const clipId = options.audioClipId;
      const cached = clipId || options.regenerate ? undefined : source.cached(spoken);
      const playback = clipId
        ? runLinkedClip(session, clipId)
        : runSpeech(session, cached);
      void playback.catch((error) => {
        const reason =
          error instanceof SpeechLoadError
            ? fallbackReason({
                offline: false,
                httpStatus: error.status,
                networkError: false,
                unplayable: false,
              })
            : playbackError(session);
        fallBack(session, reason ?? "error");
      });
    },
    preload(text) {
      if (!text.trim() || isOffline() || source.cached(text)) return;
      source.load(text);
    },
    pause() {
      const session = current;
      if (!session || session.ended) return;
      session.paused = true;
      session.playAttempt = undefined;
      if (session.browser) browser.pause();
      else if (session.progressive) session.progressive.pause();
      else session.audio?.pause();
    },
    resume() {
      const session = current;
      if (!session || session.ended) return;
      session.paused = false;
      if (session.browser) browser.resume();
      else if (session.audio) void playMedia(session, session.audio);
      else if (session.progressive) {
        const player = session.progressive;
        const resumeWithMedia = () => {
          const entry = session.downloaded;
          if (entry && active(session) && session.progressive === player) {
            playFromUrl(session, entry.acquire(), player.position(), entry);
          }
        };
        void player.resume().then(() => {
          if (context?.state !== "running" && !session.paused) resumeWithMedia();
        }, resumeWithMedia);
      }
    },
    cancel() {
      if (current) stopAudio(current);
      current = null;
      browser.cancel();
    },
    setPlaybackRate(rate) {
      if (!(rate > 0)) return;
      playbackRate = rate;
      if (current?.audio) current.audio.playbackRate = rate;
      const player = current?.progressive;
      const entry = current?.downloaded;
      if (current && active(current) && player && entry && rate !== 1) {
        playFromUrl(current, entry.acquire(), player.position(), entry);
      }
    },
    getVoices: () => browser.getVoices(),
    onVoicesChanged: (listener) => browser.onVoicesChanged(listener),
  };
}

function defaultOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function defaultContext() {
  if (typeof AudioContext !== "undefined")
    return new AudioContext({ sampleRate: PCM_SAMPLE_RATE });
}

function setAudioSession() {
  if (typeof navigator === "undefined") return;
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = "playback";
}

function unlockAudio(createAudio?: () => AudioLike) {
  if (createAudio || typeof Audio === "undefined") return;
  const primer = new Audio(SILENT);
  void primer.play().catch(() => undefined);
}
