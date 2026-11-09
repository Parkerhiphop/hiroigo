import { describe, expect, test } from "vitest";

import {
  createGeminiTtsProvider,
  extractGeminiAudio,
  GEMINI_TTS_MODEL,
  GEMINI_TTS_STYLE,
  GEMINI_TTS_URL,
  geminiTtsRequest,
} from "@/lib/tts/providers/gemini";
import { toStoredAudio } from "@/lib/tts/wav";

describe("Gemini TTS provider", () => {
  test("builds a unary interactions request and does not put the key in the URL", () => {
    const body = geminiTtsRequest("Kafka を使っています。", "Kore", GEMINI_TTS_MODEL);
    expect(body.model).toBe("gemini-3.8-flash-lite-tts");
    expect(body.response_format).toEqual({ type: "audio" });
    expect(body.generation_config.speech_config).toEqual([{ voice: "Kore" }]);
    expect(JSON.stringify(body)).toContain(GEMINI_TTS_STYLE);
    expect(JSON.stringify(body)).not.toContain("stream");
    expect(GEMINI_TTS_URL).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
  });

  test("reads the audio part and wraps raw PCM", async () => {
    const pcm = new Uint8Array(96);
    pcm[0] = 1;
    const decoy = btoa("a");
    const payload = {
      steps: [
        {
          type: "model_output",
          content: [
            { type: "audio", mime_type: "audio/wav", data: decoy },
            { type: "audio", mime_type: "audio/l16", data: bytesToBase64(pcm) },
          ],
        },
      ],
    };
    const extracted = extractGeminiAudio(payload);
    expect(extracted?.mimeType).toBe("audio/l16");
    const calls: { url: string; key?: string; body: string }[] = [];
    const provider = createGeminiTtsProvider({
      apiKey: "super-secret-key",
      fetchImpl: (async (url, init) => {
        calls.push({
          url: String(url),
          key: new Headers(init?.headers).get("x-goog-api-key") ?? undefined,
          body: String(init?.body),
        });
        return new Response(JSON.stringify(payload), { status: 200 });
      }) as typeof fetch,
    });
    const audio = await provider.synthesize("こんにちは。");
    expect(calls[0]?.url).toBe(GEMINI_TTS_URL);
    expect(calls[0]?.url).not.toContain("super-secret-key");
    expect(calls[0]?.key).toBe("super-secret-key");
    expect(calls[0]?.body).toContain("こんにちは。");
    expect(audio.mimeType).toBe("audio/l16");
    const stored = toStoredAudio(audio);
    expect(stored.contentType).toBe("audio/wav");
    expect(stored.bytes[0]).toBe("R".charCodeAt(0));
  });

  test("fails closed without echoing the API key", async () => {
    const provider = createGeminiTtsProvider({
      apiKey: "super-secret-key",
      fetchImpl: (async () => new Response("no", { status: 401 })) as typeof fetch,
    });
    await expect(provider.synthesize("あ")).rejects.toThrow(/401/);
    await expect(provider.synthesize("あ")).rejects.not.toThrow(/super-secret-key/);
  });
});

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
