/**
 * Source characters one user may send to Cloud TTS per Japan day
 * (Asia/Tokyo, midnight to midnight, no daylight saving). Playback of a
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

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;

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

/** Inclusive start of the current Japan calendar day, as a UTC timestamp. */
export function studyDayStart(now = new Date()): string {
  const tokyo = new Date(now.getTime() + TOKYO_OFFSET_MS);
  const midnightTokyoAsUtc = Date.UTC(
    tokyo.getUTCFullYear(),
    tokyo.getUTCMonth(),
    tokyo.getUTCDate(),
  );
  return new Date(midnightTokyoAsUtc - TOKYO_OFFSET_MS).toISOString();
}

export function capAllows(used: number, incoming: number, cap: number): boolean {
  return used + incoming <= cap;
}
