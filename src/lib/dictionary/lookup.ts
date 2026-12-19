import { normalizeReading } from "@/lib/cards/dedupe";
import type { Morpheme } from "@/lib/tokenize/types";

type DictionarySpellings = {
  kanji: string[];
  kana: string[];
};

type DictionaryForms = DictionarySpellings & {
  common: boolean;
  jmdict_seq: number;
};

export type DictionaryMatch = {
  id: string;
  writing: string;
  reading: string;
  pos: string[];
  gloss: string;
  common: boolean;
  query?: string;
};

export function dictionaryBaseForm(query: string, tokens: readonly Morpheme[]) {
  const [head, ...tail] = tokens;
  if (
    !head ||
    head.lemma === query ||
    !tokens.every((token, index) => token.start === (tokens[index - 1]?.end ?? 0)) ||
    tokens.at(-1)?.end !== query.length
  ) {
    return null;
  }
  if (tail.length === 0) return head.lemma;
  if (!/^(動詞|形容詞)(,|$)/u.test(head.partOfSpeech)) return null;
  return tail.every((token) => token.partOfSpeech.split(",")[0] === "助動詞")
    ? head.lemma
    : null;
}

export function rankDictionaryMatches<T extends DictionaryForms>(
  entries: readonly T[],
  query: string,
  preferredReading = "",
): T[] {
  const exact = (entry: T) =>
    Number(entry.kanji.includes(query) || entry.kana.includes(query));
  const readingMatch = (entry: T) =>
    Number(
      preferredReading !== "" &&
        entry.kana.some((kana) => normalizeReading(kana) === preferredReading),
    );
  return entries
    .slice()
    .sort(
      (a, b) =>
        readingMatch(b) - readingMatch(a) ||
        exact(b) - exact(a) ||
        Number(b.common) - Number(a.common) ||
        a.jmdict_seq - b.jmdict_seq,
    );
}

export function sameDictionaryEntry(entries: readonly DictionarySpellings[]) {
  const readingsByWriting = new Map<string, Set<string>[]>();
  for (const entry of entries) {
    const readings = new Set(entry.kana.map(normalizeReading));
    for (const writing of entry.kanji) {
      const groups = readingsByWriting.get(writing) ?? [];
      groups.push(readings);
      readingsByWriting.set(writing, groups);
    }
  }
  return (writing: string, first: string, second: string) =>
    readingsByWriting
      .get(writing)
      ?.some((readings) => readings.has(first) && readings.has(second)) ?? false;
}

/** Preserve original-form priority, then rank the remaining base-form entries. */
export function mergeDictionaryEntries<T extends DictionaryForms & { id: string }>(
  original: readonly T[],
  base: readonly T[],
  query: string,
  baseQuery: string,
): T[] {
  const entries = [
    ...rankDictionaryMatches(original, query),
    ...rankDictionaryMatches(base, baseQuery),
  ];
  const seen = new Set<string>();
  return entries
    .filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .slice(0, 5);
}
