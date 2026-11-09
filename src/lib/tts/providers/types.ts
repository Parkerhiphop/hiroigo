export type SynthesizedAudio = {
  bytes: Uint8Array;
  mimeType: string;
};

export interface CloudTtsProvider {
  readonly id: "gemini" | "chirp3" | "fake";
  readonly model: string;
  readonly voice: string;
  synthesize(text: string): Promise<SynthesizedAudio>;
}
