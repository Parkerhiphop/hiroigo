import { normalizeLemma, normalizeReading } from "@/lib/cards/dedupe";

import { isLookupQuery } from "@/lib/lookup/rank";

export type AnalyzedWord = {
  surface: string;
  reading: string;
  partOfSpeech: string;
  baseForm: string;
};

export type LookupKey = {
  lemmaKey: string;
  readingKey: string;
};

const FUNCTION_PART_OF_SPEECH = /助詞|助動詞|記号|補助記号|空白/;

export function isFunctionWord(partOfSpeech: string): boolean {
  return FUNCTION_PART_OF_SPEECH.test(partOfSpeech);
}

/**
 * Keys to increment after a successful analysis. A failed call records
 * nothing. A short lookup counts the queried word once. A sentence counts
 * each content word once; particles and the same base form are skipped.
 */
export function lookupKeysAfterAnalyze(input: {
  ok: boolean;
  text: string;
  words: readonly AnalyzedWord[];
}): LookupKey[] {
  if (!input.ok) return [];
  if (isLookupQuery(input.text)) {
    const key = explicitLookupKey(input.text, input.words);
    return key ? [key] : [];
  }
  return contentLookupKeys(input.words);
}

export function contentLookupKeys(words: readonly AnalyzedWord[]): LookupKey[] {
  const seen = new Set<string>();
  const keys: LookupKey[] = [];
  for (const word of words) {
    if (isFunctionWord(word.partOfSpeech)) continue;
    const key = wordKey(word.baseForm, word.reading);
    if (!key) continue;
    const id = `${key.lemmaKey}\u001f${key.readingKey}`;
    if (seen.has(id)) continue;
    seen.add(id);
    keys.push(key);
  }
  return keys;
}

function explicitLookupKey(
  query: string,
  words: readonly AnalyzedWord[],
): LookupKey | null {
  const lemmaQuery = normalizeLemma(query.trim());
  const readingQuery = normalizeReading(query.trim());
  const match = words.find((word) => {
    const lemma = normalizeLemma(word.baseForm);
    const surface = normalizeLemma(word.surface);
    const reading = normalizeReading(word.reading);
    return lemma === lemmaQuery || surface === lemmaQuery || reading === readingQuery;
  });
  if (match) return wordKey(match.baseForm, match.reading);
  return wordKey(query, "");
}

function wordKey(lemma: string, reading: string): LookupKey | null {
  const lemmaKey = normalizeLemma(lemma);
  if (!lemmaKey) return null;
  return { lemmaKey, readingKey: normalizeReading(reading) };
}
