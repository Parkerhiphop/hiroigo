export type TtsSpeakOptions = {
  rate?: number;
  lang?: string;
  voiceURI?: string;
  onend?: () => void;
  onerror?: (message: string) => void;
};

export type TtsVoice = {
  voiceURI: string;
  name: string;
  lang: string;
};

/**
 * Browser speech today. A later slice can implement the same methods with
 * Google Cloud TTS Chirp 3 HD and keep this one as the fallback.
 */
export interface TtsProvider {
  speak(text: string, options?: TtsSpeakOptions): void;
  pause(): void;
  resume(): void;
  cancel(): void;
  getVoices(): TtsVoice[];
  onVoicesChanged(listener: () => void): () => void;
}
