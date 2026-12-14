import type { Morpheme } from "@/lib/tokenize/types";

type DictionaryForms = {
  kanji: string[];
  kana: string[];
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
): T[] {
  const exact = (entry: T) =>
    Number(entry.kanji.includes(query) || entry.kana.includes(query));
  return entries
    .slice()
    .sort(
      (a, b) =>
        exact(b) - exact(a) ||
        Number(b.common) - Number(a.common) ||
        a.jmdict_seq - b.jmdict_seq,
    );
}
