import { describe, expect, test } from "vitest";

import { isWav, toStoredAudio, wavDurationMs, wrapPcmAsWav } from "@/lib/tts/wav";

describe("wav container", () => {
  test("wraps headerless 24 kHz PCM so a browser can play it", () => {
    const pcm = new Uint8Array(4800);
    expect(isWav(pcm)).toBe(false);
    const stored = toStoredAudio({ bytes: pcm, mimeType: "audio/l16" });
    expect(stored.contentType).toBe("audio/wav");
    expect(stored.extension).toBe("wav");
    expect(isWav(stored.bytes)).toBe(true);
    expect(stored.durationMs).toBe(100);
    expect(wavDurationMs(stored.bytes)).toBe(100);
    expect(stored.bytes.byteLength).toBe(44 + pcm.byteLength);
  });

  test("keeps a WAV or MP3 body that is already playable", () => {
    const wav = wrapPcmAsWav(new Uint8Array(48));
    const kept = toStoredAudio({ bytes: wav, mimeType: "audio/wav" });
    expect(kept.bytes).toBe(wav);
    const mp3 = new Uint8Array([0xff, 0xfb, 0x10, 0x00]);
    const encoded = toStoredAudio({ bytes: mp3, mimeType: "audio/mpeg" });
    expect(encoded.extension).toBe("mp3");
    expect(encoded.durationMs).toBeNull();
  });
});
