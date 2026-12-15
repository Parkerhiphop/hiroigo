import { katakanaToHiragana } from "@/lib/cards/dedupe";
import type { Morpheme } from "@/lib/tokenize/types";

const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・]+$/u;

/** True when the word needs no tokenizer to know its reading. */
export function isKanaOnly(word: string): boolean {
  return KANA_ONLY.test(word.normalize("NFKC").trim());
}

/**
 * Hiragana reading for a manual card, or "" when unsure. Kana-only words read
 * as themselves. Otherwise every token must carry a kana reading and the
 * tokens must cover the word with no gaps.
 */
export function guessReading(word: string, tokens: readonly Morpheme[] | null): string {
  const text = word.normalize("NFKC").trim();
  if (!text) return "";
  if (isKanaOnly(text)) return katakanaToHiragana(text);
  if (!tokens?.length) return "";
  let cursor = 0;
  let reading = "";
  for (const token of tokens) {
    if (token.start !== cursor || !KANA_ONLY.test(token.reading)) return "";
    reading += token.reading;
    cursor = token.end;
  }
  return cursor === text.length ? katakanaToHiragana(reading) : "";
}
