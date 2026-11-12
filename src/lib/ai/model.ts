/**
 * Paid-tier model for lookup and suggested cards.
 *
 * `gemini-3.1-flash-lite` is the id the slice spec named. Google's
 * deprecations page lists its shutdown as 2027-05-07 and names
 * `gemini-3.5-flash-lite` as the replacement. The pricing page lists that
 * replacement as the current cost-efficient model (standard paid: $0.30 / 1M
 * input tokens, $2.50 / 1M output tokens, thinking tokens included).
 *
 * https://ai.google.dev/gemini-api/docs/models
 * https://ai.google.dev/gemini-api/docs/pricing
 * https://ai.google.dev/gemini-api/docs/deprecations
 */
export const GEMINI_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_PROVIDER = "gemini";

/** Standard paid text rates, USD per token, derived from the per-million price. */
const INPUT_UNITS_PER_TOKEN = 30;
const OUTPUT_UNITS_PER_TOKEN = 250;
const COST_SCALE = 100_000_000;

/**
 * Estimated USD for one standard-tier text call.
 * Output tokens must already include thinking tokens; Google bills those as output.
 * Returned as a fixed 8-decimal string so it round-trips into numeric(14, 8).
 */
export function estimateGeminiCostUsd(inputTokens: number, outputTokens: number): string {
  const safeInput = nonNegativeInt(inputTokens);
  const safeOutput = nonNegativeInt(outputTokens);
  const units = safeInput * INPUT_UNITS_PER_TOKEN + safeOutput * OUTPUT_UNITS_PER_TOKEN;
  const whole = Math.trunc(units / COST_SCALE);
  const fraction = units % COST_SCALE;
  return `${whole}.${String(fraction).padStart(8, "0")}`;
}

function nonNegativeInt(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.trunc(value);
}
