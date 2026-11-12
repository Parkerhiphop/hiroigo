/**
 * Source characters one user may send to Cloud TTS per Japan day
 * (`APP_TIME_ZONE` in `src/lib/time.ts`, midnight to midnight). Playback of a
 * stored clip does not count. Override with the server env
 * `TTS_DAILY_CHAR_CAP` (a non-negative integer).
 */
export const DAILY_TTS_CHAR_CAP = 20_000;

/** One request is one sentence. Longer text stays on browser speech. */
export const MAX_TTS_CHARS = 2_000;

/**
 * Synthesis speed stored in the object key. The player changes
 * `HTMLMediaElement.playbackRate` and does not generate another file.
 */
export const SYNTHESIS_SPEED = 1;

export function dailyTtsCharCap(
  env: { TTS_DAILY_CHAR_CAP?: string } = {
    TTS_DAILY_CHAR_CAP: process.env.TTS_DAILY_CHAR_CAP,
  },
): number {
  const raw = env.TTS_DAILY_CHAR_CAP;
  if (raw == null || raw.trim() === "") return DAILY_TTS_CHAR_CAP;
  if (!/^\d+$/.test(raw.trim())) return DAILY_TTS_CHAR_CAP;
  const parsed = Number(raw.trim());
  if (!Number.isSafeInteger(parsed)) return DAILY_TTS_CHAR_CAP;
  return parsed;
}

/**
 * Playwright can send `x-tts-char-cap` so a test can fill the daily cap
 * without generating 20,000 characters. The header is ignored unless the
 * fake provider is allowed, which is never production.
 */
export function dailyTtsCharCapForRequest(
  env: { TTS_DAILY_CHAR_CAP?: string; TTS_ALLOW_FAKE?: string; NODE_ENV?: string },
  header: string | null,
): number {
  const fakeAllowed = env.TTS_ALLOW_FAKE === "1" && env.NODE_ENV !== "production";
  if (fakeAllowed && header != null && /^\d+$/.test(header.trim())) {
    const parsed = Number(header.trim());
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return dailyTtsCharCap(env);
}

export function capAllows(used: number, incoming: number, cap: number): boolean {
  return used + incoming <= cap;
}
