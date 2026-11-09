import type { TtsVoice } from "@/lib/tts/types";

export function isJapaneseVoice(lang: string): boolean {
  const normalized = lang.toLowerCase().replaceAll("_", "-");
  return normalized === "ja" || normalized.startsWith("ja-");
}

export function japaneseVoices(voices: readonly TtsVoice[]): TtsVoice[] {
  return voices.filter((voice) => isJapaneseVoice(voice.lang));
}
