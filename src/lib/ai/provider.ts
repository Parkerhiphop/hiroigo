export type AiUsage = {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
};

export type AiCompletionRequest = {
  system: string;
  user: string;
  jsonSchema: Record<string, unknown>;
  model: string;
  task?: "analyze" | "translate" | "interview_rewrite" | "dictionary_card";
  /** Test-only owner key so parallel Playwright runs do not share a call count. */
  actor?: string;
};

export type AiAudioRequest = {
  system: string;
  user: string;
  mimeType: string;
  audioBase64: string;
  model: string;
};

export type AiCompletion =
  | { ok: true; text: string; usage: AiUsage }
  | { ok: false; message: string; usage: AiUsage | null };

export interface AiProvider {
  readonly id: string;
  readonly model: string;
  complete(request: AiCompletionRequest): Promise<AiCompletion>;
  transcribe(request: AiAudioRequest): Promise<AiCompletion>;
}
