import { sha256Hex } from "@/lib/tts/audio-key";

export const READING_TITLE_MAX = 80;
export const READING_TEXT_LIMIT = 20_000;
/** About ninety seconds of Japanese speech, at roughly 300 characters a minute. */
export const READING_SOFT_CHAR_LIMIT = 450;
export const READING_UNTITLED = "未命名朗讀";

const SOFT_GUIDE_WARNING = "（僅供參考，仍可播放）";

/** CRLF becomes LF, then surrounding whitespace is removed. The stored passage. */
export function normalizeReadingText(input: string): string {
  return input.replace(/\r\n/g, "\n").trim();
}

/**
 * Title typed in the player or the rename field.
 * Blank becomes 未命名朗讀. Longer than 80 characters is rejected.
 */
export function readingTitleForSave(input: string): string | null {
  const trimmed = input.trim();
  if ([...trimmed].length > READING_TITLE_MAX) return null;
  return trimmed || READING_UNTITLED;
}

/**
 * A filled player title replaces the stored one. A blank field leaves the
 * stored title alone. A new passage with a blank field is 未命名朗讀.
 */
export function readingTitleForPlay(
  input: string,
  storedTitle: string | null,
): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    const stored = storedTitle?.trim() ?? "";
    return stored || READING_UNTITLED;
  }
  if ([...trimmed].length > READING_TITLE_MAX) return null;
  return trimmed;
}

/** One line for a collapsed card: whitespace runs become a single space. */
export function readingPreview(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

export function readingCharCount(text: string): number {
  return [...text].length;
}

export function readingLengthGuide(count: number): {
  over: boolean;
  warning: string | null;
  text: string;
} {
  const base = `${count} 字 · 一分半約 ${READING_SOFT_CHAR_LIMIT} 字`;
  const over = count > READING_SOFT_CHAR_LIMIT;
  return {
    over,
    warning: over ? SOFT_GUIDE_WARNING : null,
    text: over ? `${base}${SOFT_GUIDE_WARNING}` : base,
  };
}

export function readingTextConflictMessage(otherTitle: string): string {
  return `這段文字已在「${otherTitle}」裡。請改到那一筆編輯，或再改一下文字。話稿尚未儲存。`;
}

/** SHA-256 hex of `normalizeReadingText`. Matches the database trigger. */
export async function readingTextHash(text: string): Promise<string> {
  return sha256Hex(normalizeReadingText(text));
}

export function sortReadingSessions<T extends { lastPlayedAt: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.lastPlayedAt === b.lastPlayedAt) return 0;
    return a.lastPlayedAt < b.lastPlayedAt ? 1 : -1;
  });
}
