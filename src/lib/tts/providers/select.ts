import {
  createChirp3TtsProvider,
  CHIRP3_MODEL,
  CHIRP3_VOICE,
} from "@/lib/tts/providers/chirp3";
import { createFakeTtsProvider } from "@/lib/tts/providers/fake";
import {
  createGeminiTtsProvider,
  geminiClipModel,
  geminiVoice,
} from "@/lib/tts/providers/gemini";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";

export type TtsEnv = {
  GEMINI_API_KEY?: string;
  TTS_PROVIDER?: string;
  TTS_VOICE?: string;
  TTS_MODEL?: string;
  TTS_ALLOW_FAKE?: string;
  NODE_ENV?: string;
  GOOGLE_TTS_ACCESS_TOKEN?: string;
  GOOGLE_TTS_API_KEY?: string;
};

export function fakeTtsAllowed(env: TtsEnv): boolean {
  return env.TTS_ALLOW_FAKE === "1" && env.NODE_ENV !== "production";
}

/**
 * Gemini is the default when `GEMINI_API_KEY` is set. `TTS_PROVIDER=chirp3`
 * selects Chirp 3 HD and does not fall through to Gemini. The fake provider
 * is only for tests (`x-tts-provider: fake` or `TTS_PROVIDER=fake`).
 */
export function selectCloudTts(
  env: TtsEnv,
  requested?: string | null,
): CloudTtsProvider | null {
  const wantsFake =
    fakeTtsAllowed(env) && (requested === "fake" || env.TTS_PROVIDER === "fake");
  if (wantsFake) return createFakeTtsProvider();

  if (env.TTS_PROVIDER === "chirp3") {
    const token = env.GOOGLE_TTS_ACCESS_TOKEN?.trim();
    const apiKey = env.GOOGLE_TTS_API_KEY?.trim();
    if (!token && !apiKey) return null;
    return createChirp3TtsProvider({
      accessToken: token,
      apiKey,
      voice: env.TTS_VOICE?.trim() || CHIRP3_VOICE,
    });
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return createGeminiTtsProvider({
    apiKey,
    voice: geminiVoice(env.TTS_VOICE),
    model: geminiClipModel(env.TTS_MODEL),
  });
}

export function defaultClipLookup(): { voice: string; model: string } {
  return { voice: geminiVoice(), model: geminiClipModel() };
}

export { CHIRP3_MODEL };
