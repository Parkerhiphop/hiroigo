/**
 * Calm 面接 pace used to estimate how long a script takes to say.
 * About 350 Japanese characters per minute, whitespace excluded.
 */
export const INTERVIEW_CHARS_PER_MINUTE = 350;

export function estimateReadSeconds(script: string): number {
  const chars = [...script.replace(/\s+/g, "")].length;
  if (chars === 0) return 0;
  return Math.max(1, Math.round((chars * 60) / INTERVIEW_CHARS_PER_MINUTE));
}
