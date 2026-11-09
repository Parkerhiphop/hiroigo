export const MISSING_GEMINI_KEY_MESSAGE =
  "還沒有設定 GEMINI_API_KEY。請在 Cloudflare Worker 的 Secrets 加上付費版 Gemini 的 API 金鑰。";

/**
 * Read one server env var. Bracket access is deliberate: vinext inlines
 * `process.env.NEXT_PUBLIC_*` (and any other static `process.env.NAME` it
 * sees) at `vite build`. A Worker secret exists only after the isolate
 * starts, so a dotted read would ship as undefined.
 */
export function readServerEnv(
  env: Record<string, string | undefined>,
  name: string,
): string | null {
  const value = env[name];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readGeminiApiKey(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return readServerEnv(env, "GEMINI_API_KEY");
}

/** Playwright sets this. A production Worker ignores it even if the var leaks. */
export function isFakeAiEnabled(
  env: { E2E_AI_FAKE?: string; NODE_ENV?: string } = process.env,
): boolean {
  return env.E2E_AI_FAKE === "1" && env.NODE_ENV !== "production";
}
