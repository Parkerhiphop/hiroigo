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
};

export type AiCompletion =
  | { ok: true; text: string; usage: AiUsage }
  | { ok: false; message: string; usage: AiUsage | null };

export interface AiProvider {
  readonly id: string;
  readonly model: string;
  complete(request: AiCompletionRequest): Promise<AiCompletion>;
}
