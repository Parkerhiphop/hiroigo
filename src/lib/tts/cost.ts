/**
 * Gemini 3.8 Flash-Lite TTS standard paid rates through 31 Dec 2026.
 * https://ai.google.dev/gemini-api/docs/pricing
 * Audio output is 25 tokens per second. `inputTokens` on a `tts` usage row
 * is the source character count (the daily cap), treated here as one text
 * token each. That overestimates English and is close for Japanese.
 */
export const GEMINI_TTS_INPUT_USD_PER_MILLION = 0.5;
export const GEMINI_TTS_OUTPUT_USD_PER_MILLION = 6;
export const GEMINI_TTS_AUDIO_TOKENS_PER_SECOND = 25;

export function estimateGeminiTtsCost(
  characters: number,
  durationMs: number | null,
): { inputTokens: number; outputTokens: number | null; estCost: number } {
  const outputTokens =
    durationMs == null
      ? null
      : Math.round((durationMs / 1000) * GEMINI_TTS_AUDIO_TOKENS_PER_SECOND);
  const estCost =
    (characters / 1_000_000) * GEMINI_TTS_INPUT_USD_PER_MILLION +
    ((outputTokens ?? 0) / 1_000_000) * GEMINI_TTS_OUTPUT_USD_PER_MILLION;
  return {
    inputTokens: characters,
    outputTokens,
    estCost: Math.round(estCost * 1_000_000) / 1_000_000,
  };
}
