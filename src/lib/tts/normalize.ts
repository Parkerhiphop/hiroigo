/** NFC, trimmed, with any whitespace run (including ideographic space) collapsed. */
export function normalizeAudioText(input: string): string {
  return input
    .normalize("NFC")
    .replace(/[\s\u3000]+/gu, " ")
    .trim();
}

/** Unicode code points, after normalization. This is the unit the daily cap counts. */
export function audioCharCount(input: string): number {
  const normalized = normalizeAudioText(input);
  return [...normalized].length;
}
