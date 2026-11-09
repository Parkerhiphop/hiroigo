import { describe, expect, test } from "vitest";

import { audioClipIdentity } from "@/lib/tts/audio-key";
import { audioCharCount, normalizeAudioText } from "@/lib/tts/normalize";

const userId = "11111111-1111-1111-1111-111111111111";

describe("audio text identity", () => {
  test("normalizes whitespace and composed kana before hashing", async () => {
    expect(normalizeAudioText("  Kafka\nを\u3000使う。  ")).toBe("Kafka を 使う。");
    expect(audioCharCount("  あ  ")).toBe(1);
    const composed = await audioClipIdentity({
      userId,
      text: "\u304c",
      voice: "Kore",
      model: "gemini-3.8-flash-lite-tts",
      extension: "wav",
    });
    const combining = await audioClipIdentity({
      userId,
      text: "\u304b\u3099",
      voice: "Kore",
      model: "gemini-3.8-flash-lite-tts",
      extension: "wav",
    });
    expect(combining.textHash).toBe(composed.textHash);
    expect(combining.key).toBe(composed.key);
  });

  test("object key includes voice, model, and speed; text hash does not", async () => {
    const base = await audioClipIdentity({
      userId,
      text: "Kafka を使っています。",
      voice: "Kore",
      model: "gemini-3.8-flash-lite-tts",
      speed: 1,
      extension: "wav",
    });
    const otherVoice = await audioClipIdentity({
      userId,
      text: "Kafka を使っています。",
      voice: "Aoede",
      model: "gemini-3.8-flash-lite-tts",
      speed: 1,
      extension: "wav",
    });
    const faster = await audioClipIdentity({
      userId,
      text: "Kafka を使っています。",
      voice: "Kore",
      model: "gemini-3.8-flash-lite-tts",
      speed: 1.25,
      extension: "wav",
    });
    expect(otherVoice.textHash).toBe(base.textHash);
    expect(faster.textHash).toBe(base.textHash);
    expect(otherVoice.key).not.toBe(base.key);
    expect(faster.key).not.toBe(base.key);
    expect(base.key.startsWith(`${userId}/`)).toBe(true);
    expect(base.key.endsWith(".wav")).toBe(true);
  });

  test("rejects an owner id that could escape the prefix", async () => {
    await expect(
      audioClipIdentity({
        userId: "../other",
        text: "あ",
        voice: "Kore",
        model: "gemini-3.8-flash-lite-tts",
        extension: "wav",
      }),
    ).rejects.toThrow("invalid audio owner");
  });
});
