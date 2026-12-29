export type TtsFallbackReason =
  "offline" | "unavailable" | "limited" | "error" | "clip-unavailable";

export type TtsEngineStatus = {
  engine: "ai" | "browser" | "anki";
  reason: TtsFallbackReason | null;
};

export type TtsSpeakOptions = {
  rate?: number;
  lang?: string;
  voiceURI?: string;
  audioClipId?: string | null;
  /**
   * Replace the stored clip. The playback rate is not sent: speed changes
   * `playbackRate` on the audio element.
   */
  regenerate?: boolean;
  /** When false, play a stored clip or fall back to the browser. Do not synthesize. */
  synthesize?: boolean;
  /** Fires once when AI audio starts playing. */
  onstart?: () => void;
  onend?: () => void;
  onerror?: (message: string) => void;
  onfallback?: (reason: TtsFallbackReason) => void;
};

export type TtsVoice = {
  voiceURI: string;
  name: string;
  lang: string;
};

/**
 * What the cards and the read-aloud page call. `createCloudTts` tries stored
 * AI audio first and delegates to browser speech when that fails.
 */
export interface TtsProvider {
  speak(text: string, options?: TtsSpeakOptions): void;
  preload?(text: string): void;
  pause(): void;
  resume(): void;
  cancel(): void;
  /** Progressive playback applies a new rate once the clip has downloaded. */
  setPlaybackRate?(rate: number): void;
  getVoices(): TtsVoice[];
  onVoicesChanged(listener: () => void): () => void;
}
