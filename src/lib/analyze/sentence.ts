import { looksLikeChinese } from "@/lib/analyze/input-mode";
import { isLookupQuery } from "@/lib/lookup/rank";
import type { Morpheme } from "@/lib/tokenize/types";

function wordTokens(tokens: readonly Morpheme[]) {
  return tokens.filter(
    (token) =>
      !/記号|空白/u.test(token.partOfSpeech) && !/^[、，,／/\s]+$/u.test(token.surface),
  );
}

export function isWordList(text: string, tokens: readonly Morpheme[]): boolean {
  const parts = [...text.matchAll(/[^、，,／/\s]+/gu)];
  const words = wordTokens(tokens);
  return (
    parts.length > 1 &&
    parts.every(({ 0: part, index }) => {
      const end = index + part.length;
      return words.filter((token) => token.start < end && token.end > index).length === 1;
    })
  );
}

export function isTranslatableSentence(
  text: string,
  tokens: readonly Morpheme[],
): boolean {
  return (
    !/[\r\n\u2028\u2029]/u.test(text) &&
    !looksLikeChinese(text) &&
    !isLookupQuery(text) &&
    wordTokens(tokens).length >= 2 &&
    !isWordList(text, tokens)
  );
}

export function shouldAutoTranslateSentence(text: string): boolean {
  return [...text].length <= 500;
}
