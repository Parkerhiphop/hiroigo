import { isFakeAiEnabled, MISSING_GEMINI_KEY_MESSAGE, readGeminiApiKey } from "./env";
import { FakeAiProvider } from "./fake";
import { GeminiAiProvider } from "./gemini";
import type { AiProvider } from "./provider";

export function resolveAiProvider(
  env: Record<string, string | undefined> = process.env,
): { ok: true; provider: AiProvider } | { ok: false; message: string } {
  if (isFakeAiEnabled(env)) return { ok: true, provider: new FakeAiProvider() };
  const apiKey = readGeminiApiKey(env);
  if (!apiKey) return { ok: false, message: MISSING_GEMINI_KEY_MESSAGE };
  return { ok: true, provider: new GeminiAiProvider({ apiKey }) };
}
