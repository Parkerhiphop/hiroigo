import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import { PCM_SAMPLE_RATE, wrapPcmAsWav } from "@/lib/tts/wav";

/** Deterministic clip for Playwright and local runs. Never calls a network. */
export function createFakeTtsProvider(): CloudTtsProvider {
  return {
    id: "fake",
    model: "fake-wav",
    voice: "Kore",
    async *synthesizeStream() {
      const chunk = new Uint8Array((PCM_SAMPLE_RATE * 2) / 10);
      for (let index = 0; index < 8; index++) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, 70));
        yield chunk;
      }
    },
    async synthesize() {
      return { bytes: wrapPcmAsWav(new Uint8Array(480)), mimeType: "audio/wav" };
    },
  };
}
