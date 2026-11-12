export const READING_TITLE_LIMIT = 40;
export const READING_TEXT_LIMIT = 20_000;

export function normalizeReadingText(input: string): string {
  return input.replace(/\r\n/g, "\n").trim();
}

/** First non-empty line, truncated so a history row stays one line. */
export function readingTitle(text: string): string {
  const line = normalizeReadingText(text)
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (!line) return "未命名朗讀";
  const chars = [...line];
  if (chars.length <= READING_TITLE_LIMIT) return chars.join("");
  return `${chars.slice(0, READING_TITLE_LIMIT - 1).join("")}…`;
}

export function readingCharCount(text: string): number {
  return [...text].length;
}
