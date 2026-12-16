import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { lookupKeyId, type LookupKind } from "@/lib/lookup/keys";
import type { Morpheme } from "@/lib/tokenize/types";

export type SentenceCard = {
  id: string;
  type: "vocab" | "grammar";
  lemma: string | null;
  reading: string | null;
  pattern: string | null;
  meaningZh: string | null;
  lookupCount: number;
};

export type SentenceMatch = {
  cardId: string;
  kind: "vocab" | "grammar";
  headline: string;
  reading: string | null;
  meaningZh: string | null;
  lookupCount: number;
  tokenIndex: number;
};

export type UnmatchedSpan = {
  surface: string;
  lemma: string;
  reading: string;
  partOfSpeech: string;
  tokenIndex: number;
};

export type LocalLookupKey = {
  kind: LookupKind;
  lemmaKey: string;
  readingKey: string;
  cardId: string;
};

const MAX_GRAMMAR_TOKENS = 12;
const SKIPPABLE = /助詞|助動詞|記号|補助記号|空白|接頭詞|接頭辞|非自立/;

/** Particles, auxiliaries, symbols, and bound forms are not content words. */
export function isSkippableMorpheme(partOfSpeech: string): boolean {
  return SKIPPABLE.test(partOfSpeech);
}

/** Textbook pattern with the leading 〜 removed, after the shared canonical form. */
export function grammarLiteral(pattern: string): string {
  return canonicalizeGrammarPattern(pattern).replaceAll("〜", "");
}

export function matchSentence(
  tokens: readonly Morpheme[],
  cards: readonly SentenceCard[],
  sameEntry: (lemma: string, tokenReading: string, cardReading: string) => boolean = () =>
    false,
): { matches: SentenceMatch[]; unmatched: UnmatchedSpan[] } {
  const covered = new Set<number>();
  const matches: SentenceMatch[] = [];

  for (const span of grammarSpans(tokens, cards)) {
    covered.add(span.tokenIndex);
    for (let index = span.start; index < span.end; index += 1) covered.add(index);
    matches.push({
      cardId: span.card.id,
      kind: "grammar",
      headline: span.card.pattern ?? "",
      reading: null,
      meaningZh: span.card.meaningZh,
      lookupCount: span.card.lookupCount,
      tokenIndex: span.start,
    });
  }

  const vocabByLemma = new Map<string, SentenceCard[]>();
  for (const card of cards) {
    if (card.type !== "vocab" || !card.lemma) continue;
    const key = normalizeLemma(card.lemma);
    if (!key) continue;
    const list = vocabByLemma.get(key) ?? [];
    list.push(card);
    vocabByLemma.set(key, list);
  }

  const unmatched: UnmatchedSpan[] = [];
  const usedVocab = new Set<string>();
  tokens.forEach((token, index) => {
    if (covered.has(index) || isSkippableMorpheme(token.partOfSpeech)) return;
    const lemma = token.lemma && token.lemma !== "*" ? token.lemma : token.surface;
    const key = normalizeLemma(lemma);
    const candidates = vocabByLemma.get(key) ?? [];
    const reading = token.surface === lemma ? normalizeReading(token.reading) : "";
    const card = reading
      ? (pickCard(
          candidates.filter((card) => normalizeReading(card.reading ?? "") === reading),
        ) ??
        pickCard(candidates.filter((card) => !normalizeReading(card.reading ?? ""))) ??
        pickCard(
          candidates.filter((card) =>
            sameEntry(key, reading, normalizeReading(card.reading ?? "")),
          ),
        ))
      : pickCard(candidates);
    if (!card) {
      unmatched.push({
        surface: token.surface,
        lemma,
        reading: token.reading,
        partOfSpeech: token.partOfSpeech,
        tokenIndex: index,
      });
      return;
    }
    if (usedVocab.has(card.id)) return;
    usedVocab.add(card.id);
    matches.push({
      cardId: card.id,
      kind: "vocab",
      headline: card.lemma ?? lemma,
      reading: card.reading,
      meaningZh: card.meaningZh,
      lookupCount: card.lookupCount,
      tokenIndex: index,
    });
  });

  matches.sort((a, b) => a.tokenIndex - b.tokenIndex || a.cardId.localeCompare(b.cardId));
  return { matches, unmatched };
}

/** One bump per matched card. Particles never appear here. Reading is the card's. */
export function lookupKeysForMatches(
  matches: readonly SentenceMatch[],
  cards: readonly SentenceCard[],
): LocalLookupKey[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const seen = new Set<string>();
  const keys: LocalLookupKey[] = [];
  for (const match of matches) {
    const card = byId.get(match.cardId);
    if (!card) continue;
    const key = keyForCard(card);
    if (!key) continue;
    const id = lookupKeyId(key);
    if (seen.has(id)) continue;
    seen.add(id);
    keys.push(key);
  }
  return keys;
}

function keyForCard(card: SentenceCard): LocalLookupKey | null {
  if (card.type === "grammar") {
    const lemmaKey = canonicalizeGrammarPattern(card.pattern ?? "");
    if (!lemmaKey) return null;
    return { kind: "grammar", lemmaKey, readingKey: "", cardId: card.id };
  }
  const lemmaKey = normalizeLemma(card.lemma ?? "");
  if (!lemmaKey) return null;
  return {
    kind: "vocab",
    lemmaKey,
    readingKey: normalizeReading(card.reading ?? ""),
    cardId: card.id,
  };
}

type GrammarSpan = {
  card: SentenceCard;
  start: number;
  end: number;
  chars: number;
  tokenIndex: number;
};

function grammarSpans(
  tokens: readonly Morpheme[],
  cards: readonly SentenceCard[],
): GrammarSpan[] {
  const candidates: GrammarSpan[] = [];
  for (const card of cards) {
    if (card.type !== "grammar" || !card.pattern) continue;
    const literal = grammarLiteral(card.pattern);
    if ([...literal].length < 2) continue;
    for (let start = 0; start < tokens.length; start += 1) {
      let joined = "";
      const limit = Math.min(tokens.length, start + MAX_GRAMMAR_TOKENS);
      for (let end = start; end < limit; end += 1) {
        joined += tokens[end]?.surface ?? "";
        if ([...joined].length > [...literal].length + 8) break;
        if (grammarLiteral(joined) !== literal) continue;
        candidates.push({
          card,
          start,
          end: end + 1,
          chars: [...joined].length,
          tokenIndex: start,
        });
      }
    }
  }
  candidates.sort(
    (a, b) =>
      b.chars - a.chars ||
      b.card.lookupCount - a.card.lookupCount ||
      a.start - b.start ||
      a.card.id.localeCompare(b.card.id),
  );
  const covered = new Set<number>();
  const used = new Set<string>();
  const chosen: GrammarSpan[] = [];
  for (const candidate of candidates) {
    if (used.has(candidate.card.id)) continue;
    let overlap = false;
    for (let index = candidate.start; index < candidate.end; index += 1) {
      if (covered.has(index)) overlap = true;
    }
    if (overlap) continue;
    for (let index = candidate.start; index < candidate.end; index += 1) {
      covered.add(index);
    }
    used.add(candidate.card.id);
    chosen.push(candidate);
  }
  return chosen;
}

function pickCard(cards: readonly SentenceCard[]): SentenceCard | null {
  return (
    cards
      .slice()
      .sort((a, b) => b.lookupCount - a.lookupCount || a.id.localeCompare(b.id))[0] ??
    null
  );
}
