import type { CloudTtsProvider, SynthesizedAudio } from "@/lib/tts/providers/types";

/**
 * Google Cloud Text-to-Speech Chirp 3: HD.
 * https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd
 *
 * Voice ids are `<locale>-Chirp3-HD-<name>`, for example `ja-JP-Chirp3-HD-Kore`.
 * Each voice is one locale. The docs do not say a Japanese voice will speak
 * embedded English, so this provider is not the default for 就活 scripts.
 * Chirp 3 HD also does not accept a speaking rate. Auth is a bearer token
 * from Application Default Credentials. An API key is accepted only when no
 * bearer token is set.
 *
 * Batch synthesis can return MP3, which the browser plays as-is.
 */
export const CHIRP3_MODEL = "chirp-3-hd";
export const CHIRP3_VOICE = "ja-JP-Chirp3-HD-Kore";
export const CHIRP3_LANGUAGE = "ja-JP";
export const CHIRP3_URL = "https://texttospeech.googleapis.com/v1/text:synthesize";

export function chirp3Request(text: string, voice = CHIRP3_VOICE) {
  return {
    input: { text },
    voice: { languageCode: CHIRP3_LANGUAGE, name: voice },
    audioConfig: { audioEncoding: "MP3" },
  };
}

export function createChirp3TtsProvider(input: {
  accessToken?: string;
  apiKey?: string;
  voice?: string;
  fetchImpl?: typeof fetch;
}): CloudTtsProvider {
  const token = input.accessToken?.trim() ?? "";
  const apiKey = input.apiKey?.trim() ?? "";
  const voice = input.voice?.trim() || CHIRP3_VOICE;
  const fetchImpl = input.fetchImpl ?? fetch;
  return {
    id: "chirp3",
    model: CHIRP3_MODEL,
    voice,
    async synthesize(text: string): Promise<SynthesizedAudio> {
      const url = token ? CHIRP3_URL : `${CHIRP3_URL}?key=${encodeURIComponent(apiKey)}`;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;
      const response = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(chirp3Request(text, voice)),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`Chirp 3 TTS failed: ${response.status}`);
      const payload = (await response.json()) as { audioContent?: string };
      if (!payload.audioContent) throw new Error("Chirp 3 TTS returned no audio");
      return { bytes: decodeBase64(payload.audioContent), mimeType: "audio/mpeg" };
    },
  };
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
