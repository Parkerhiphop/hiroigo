import { estimateGeminiCostUsd, GEMINI_MODEL, GEMINI_PROVIDER } from "./model.ts";
import type {
  AiAudioRequest,
  AiCompletion,
  AiCompletionRequest,
  AiProvider,
  AiUsage,
} from "./provider.ts";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiPart = { text?: string; thought?: boolean };

type GeminiBody = {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
  error?: { message?: string };
};

export class GeminiAiProvider implements AiProvider {
  readonly id = GEMINI_PROVIDER;
  readonly model: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { apiKey: string; fetchImpl?: typeof fetch; model?: string }) {
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.model = options.model ?? GEMINI_MODEL;
  }

  async complete(request: AiCompletionRequest): Promise<AiCompletion> {
    const model = request.model || this.model;
    return this.post(
      model,
      geminiGenerateBody({
        system: request.system,
        parts: [{ text: request.user }],
        jsonSchema: request.jsonSchema,
        maxOutputTokens: request.task === "dictionary_card" ? 512 : 8192,
      }),
      20_000,
    );
  }

  async transcribe(request: AiAudioRequest): Promise<AiCompletion> {
    const model = request.model || this.model;
    return this.post(
      model,
      geminiGenerateBody({
        system: request.system,
        parts: [
          { text: request.user },
          { inlineData: { mimeType: request.mimeType, data: request.audioBase64 } },
        ],
        maxOutputTokens: 4096,
      }),
      30_000,
    );
  }

  private async post(
    model: string,
    payload: ReturnType<typeof geminiGenerateBody>,
    timeoutMs: number,
  ): Promise<AiCompletion> {
    const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`;
    try {
      const response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await response.text();
      return parseGeminiHttp({
        status: response.status,
        body,
        model,
        apiKey: this.apiKey,
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      return {
        ok: false,
        message: timedOut ? "AI 連線逾時。請再試一次。" : "AI 連線失敗。請再試一次。",
        usage: null,
      };
    }
  }
}

type GeminiRequestPart =
  { text: string } | { inlineData: { mimeType: string; data: string } };

export function geminiGenerateBody(input: {
  system: string;
  parts: GeminiRequestPart[];
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens: number;
}) {
  return {
    systemInstruction: { parts: [{ text: input.system }] },
    contents: [{ role: "user", parts: input.parts }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: input.maxOutputTokens,
      ...(input.jsonSchema
        ? {
            responseMimeType: "application/json",
            responseJsonSchema: input.jsonSchema,
          }
        : {}),
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    },
  };
}

export function parseGeminiHttp(input: {
  status: number;
  body: string;
  model: string;
  apiKey: string;
}): AiCompletion {
  const payload = parseBody(input.body);
  const usage = usageFrom(payload, input.model);
  if (input.status < 200 || input.status >= 300) {
    console.error(
      `Gemini error: HTTP ${input.status} model=${input.model} ${redactSecret(input.body, input.apiKey)}`,
    );
    return {
      ok: false,
      message: `AI 沒有回應（HTTP ${input.status}）。請稍後再試。`,
      usage,
    };
  }
  const text = candidateText(payload);
  if (!text) {
    return { ok: false, message: "AI 沒有回傳內容。請再試一次。", usage };
  }
  return { ok: true, text, usage: usage ?? emptyUsage(input.model) };
}

export function redactSecret(text: string, secret: string): string {
  if (!secret) return text.slice(0, 500);
  return text.replaceAll(secret, "[redacted]").slice(0, 500);
}

function parseBody(body: string): GeminiBody | null {
  try {
    const value = JSON.parse(body) as GeminiBody;
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function candidateText(payload: GeminiBody | null): string {
  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => part.thought !== true && typeof part.text === "string")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

function usageFrom(payload: GeminiBody | null, model: string): AiUsage | null {
  const meta = payload?.usageMetadata;
  if (!meta) return null;
  const inputTokens = count(meta.promptTokenCount);
  const outputTokens = count(meta.candidatesTokenCount) + count(meta.thoughtsTokenCount);
  return {
    provider: GEMINI_PROVIDER,
    model,
    inputTokens,
    outputTokens,
  };
}

function emptyUsage(model: string): AiUsage {
  return { provider: GEMINI_PROVIDER, model, inputTokens: 0, outputTokens: 0 };
}

function count(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

export function costForUsage(usage: AiUsage | null): string {
  if (!usage || usage.provider !== GEMINI_PROVIDER) return "0.00000000";
  return estimateGeminiCostUsd(usage.inputTokens, usage.outputTokens);
}
