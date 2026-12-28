export const MAX_SAVED_TAG_CARDS = 100;
export const MAX_TAG_LENGTH = 40;
export const MAX_TAGS_PER_CARD = 20;
export const JLPT_LEVELS = [1, 2, 3, 4, 5] as const;
export type JlptLevel = (typeof JLPT_LEVELS)[number];

export function isJlptLevel(value: unknown): value is JlptLevel {
  return typeof value === "number" && (JLPT_LEVELS as readonly number[]).includes(value);
}

/** Mirrors public.jlpt_level_from_tags: the hardest N1-N5 named in the tags. */
export function jlptLevelFromTags(tags: readonly string[]): JlptLevel | null {
  let best: number | null = null;
  for (const tag of tags) {
    for (const match of tag.matchAll(/N([1-5])(?![0-9])/g)) {
      const level = Number(match[1]);
      if (best === null || level < best) best = level;
    }
  }
  return isJlptLevel(best) ? best : null;
}

export function normalizeTag(raw: string): string {
  return raw.normalize("NFKC").trim();
}

export function tagError(raw: string): string | null {
  const tag = normalizeTag(raw);
  if (!tag) return "標籤不能是空的。";
  if ([...tag].length > MAX_TAG_LENGTH) return `標籤最多 ${MAX_TAG_LENGTH} 字。`;
  return null;
}

/**
 * `anki` and Anki deck names are shown as the level badge and the source, not
 * as user tags. Subdecks contain `::`; top-level deck names come from the
 * import batches as `deckNames`.
 */
export function isSystemTag(tag: string, deckNames: readonly string[] = []): boolean {
  return tag === "anki" || tag.includes("::") || deckNames.includes(tag);
}

export function visibleTags(
  tags: readonly string[],
  deckNames: readonly string[] = [],
): string[] {
  return tags.filter((tag) => !isSystemTag(tag, deckNames));
}
