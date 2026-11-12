import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import { wrapPcmAsWav } from "@/lib/tts/wav";

/** Deterministic clip for Playwright and local runs. Never calls a network. */
export function createFakeTtsProvider(): CloudTtsProvider {
  return {
    id: "fake",
    model: "fake-wav",
    voice: "Kore",
    async synthesize() {
      return { bytes: wrapPcmAsWav(new Uint8Array(480)), mimeType: "audio/wav" };
    },
  };
}
