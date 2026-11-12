import type { CardType } from "@/lib/cards/types";

const SEPARATOR = "\u001f";

/** Wave dash, fullwidth tilde, ASCII tilde, and the lookalikes people paste. */
const TILDE_VARIANTS = /[~～〜∼⁓˜〰]/g;
const CANONICAL_TILDE = "〜";

const WHITESPACE = /\s+/g;

const TRAILING_PUNCTUATION = /[。．.！!？?、，,｡､…⋯・‥~～〜]+$/u;

export type DedupeInput =
  | { type: "vocab"; lemma: string; reading: string }
  | { type: "grammar"; pattern: string }
  | { type: "sentence"; text: string };

function compact(input: string): string {
  return input.normalize("NFKC").replace(WHITESPACE, "");
}

/** Katakana (after NFKC, so halfwidth is already fullwidth) becomes hiragana. */
export function katakanaToHiragana(input: string): string {
  return input.replace(/[\u30a1-\u30f6]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) - 0x60),
  );
}

export function normalizeLemma(input: string): string {
  return compact(input);
}

export function normalizeReading(input: string): string {
  return katakanaToHiragana(compact(input));
}

export function normalizePattern(input: string): string {
  return compact(input).replace(TILDE_VARIANTS, CANONICAL_TILDE);
}

/**
 * Folds the わけにはいかない family onto one textbook headword.
 * わけにもいかない, わけにはいきません, and the ぬ / ん forms share a key.
 * A leading 〜 is kept, so a bare pattern stays distinct from the tilde form.
 */
export function canonicalizeGrammarPattern(input: string): string {
  let value = normalizePattern(input);
  const cousins: readonly [string, string][] = [
    ["わけにもいきません", "わけにはいかない"],
    ["わけにはいきません", "わけにはいかない"],
    ["わけにもいかない", "わけにはいかない"],
    ["わけにもいかぬ", "わけにはいかない"],
    ["わけにはいかぬ", "わけにはいかない"],
    ["わけにもいかん", "わけにはいかない"],
    ["わけにはいかん", "わけにはいかない"],
  ];
  for (const [from, to] of cousins) value = value.replaceAll(from, to);
  return value;
}

export function normalizeSentence(input: string): string {
  return compact(input).replace(TRAILING_PUNCTUATION, "");
}

/**
 * Identity of a card for one user.
 * Vocab is dictionary form plus hiragana reading.
 * Grammar is a whitespace-stripped pattern with one tilde character,
 * and the わけにはいかない cousins share that key.
 * Sentence is NFKC, no whitespace, no trailing punctuation.
 */
export function dedupeKey(input: DedupeInput): string {
  switch (input.type) {
    case "vocab":
      return ["vocab", normalizeLemma(input.lemma), normalizeReading(input.reading)].join(
        SEPARATOR,
      );
    case "grammar":
      return ["grammar", canonicalizeGrammarPattern(input.pattern)].join(SEPARATOR);
    case "sentence":
      return ["sentence", normalizeSentence(input.text)].join(SEPARATOR);
  }
}

export function dedupeKeyForCard(card: {
  type: CardType;
  lemma?: string;
  reading?: string;
  pattern?: string;
  text?: string;
}): string {
  switch (card.type) {
    case "vocab":
      return dedupeKey({
        type: "vocab",
        lemma: card.lemma ?? "",
        reading: card.reading ?? "",
      });
    case "grammar":
      return dedupeKey({ type: "grammar", pattern: card.pattern ?? "" });
    case "sentence":
      return dedupeKey({ type: "sentence", text: card.text ?? "" });
  }
}
