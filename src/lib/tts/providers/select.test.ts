import { describe, expect, test } from "vitest";

import {
  CHIRP3_URL,
  CHIRP3_VOICE,
  chirp3Request,
  createChirp3TtsProvider,
} from "@/lib/tts/providers/chirp3";
import { selectCloudTts } from "@/lib/tts/providers/select";

describe("pluggable TTS providers", () => {
  test("Chirp 3 HD asks for MP3 and does not send a speaking rate", async () => {
    const body = chirp3Request("Hello");
    expect(body.voice.name).toBe("ja-JP-Chirp3-HD-Kore");
    expect(body.audioConfig).toEqual({ audioEncoding: "MP3" });
    expect(JSON.stringify(body)).not.toContain("speakingRate");
    const calls: { url: string; authorization?: string }[] = [];
    const provider = createChirp3TtsProvider({
      accessToken: "ya29-test",
      fetchImpl: (async (url, init) => {
        calls.push({
          url: String(url),
          authorization: new Headers(init?.headers).get("authorization") ?? undefined,
        });
        return Response.json({ audioContent: btoa("mp3") });
      }) as typeof fetch,
    });
    const audio = await provider.synthesize("あ");
    expect(provider.model).toBe("chirp-3-hd");
    expect(provider.voice).toBe(CHIRP3_VOICE);
    expect(calls[0]?.url).toBe(CHIRP3_URL);
    expect(calls[0]?.authorization).toBe("Bearer ya29-test");
    expect(audio.mimeType).toBe("audio/mpeg");
  });

  test("selects Gemini by default, Chirp only when asked, and fake only outside production", async () => {
    expect(selectCloudTts({})).toBeNull();
    const gemini = selectCloudTts({ GEMINI_API_KEY: "key" });
    expect(gemini?.id).toBe("gemini");
    expect(gemini?.model).toBe("gemini-3.8-flash-lite-tts");
    expect(selectCloudTts({ TTS_PROVIDER: "chirp3", GEMINI_API_KEY: "key" })).toBeNull();
    expect(
      selectCloudTts({ TTS_PROVIDER: "chirp3", GOOGLE_TTS_ACCESS_TOKEN: "token" })?.id,
    ).toBe("chirp3");
    expect(
      selectCloudTts(
        { TTS_ALLOW_FAKE: "1", NODE_ENV: "development", GEMINI_API_KEY: "key" },
        "fake",
      )?.id,
    ).toBe("fake");
    expect(
      selectCloudTts({ TTS_ALLOW_FAKE: "1", NODE_ENV: "production" }, "fake")?.id,
    ).not.toBe("fake");
    expect(selectCloudTts({ NODE_ENV: "development" }, "fake")).toBeNull();
  });
});
