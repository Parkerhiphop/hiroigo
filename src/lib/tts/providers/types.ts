export type SynthesizedAudio = {
  bytes: Uint8Array;
  mimeType: string;
};

export interface CloudTtsProvider {
  readonly id: "gemini" | "chirp3" | "fake";
  readonly model: string;
  readonly voice: string;
  /** Headerless 24 kHz mono 16-bit little-endian PCM. */
  synthesizeStream?(text: string): AsyncGenerator<Uint8Array>;
  synthesize(text: string): Promise<SynthesizedAudio>;
}
