import { dedupeKeyForCard, canonicalizeGrammarPattern } from "@/lib/cards/dedupe";
import { cardSpokenText } from "@/lib/cards/spoken";
import { CARD_TYPE_LABEL, type CardType } from "@/lib/cards/types";

import type { SuggestedCard } from "./schema";

export type PreparedSuggestion = {
  index: number;
  type: CardType;
  typeLabel: string;
  lemma: string;
  reading: string;
  pattern: string;
  text: string;
  meaningZh: string;
  notes: string;
  tags: string[];
  snippet: string;
  translation: string;
  contextNote: string;
  headline: string;
  spoken: string;
  dedupeKey: string;
};

export function prepareSuggestion(
  card: SuggestedCard,
  index: number,
): PreparedSuggestion {
  const type = card.type;
  const lemma = type === "vocab" ? card.lemma.trim() : "";
  const reading = type === "vocab" ? card.reading.trim() : "";
  const pattern = type === "grammar" ? canonicalizeGrammarPattern(card.pattern) : "";
  const text = type === "sentence" ? card.text.trim() : "";
  const prepared = {
    index,
    type,
    typeLabel: CARD_TYPE_LABEL[type],
    lemma,
    reading,
    pattern,
    text,
    meaningZh: card.meaningZh.trim(),
    notes: card.notes.trim(),
    tags: uniqueTags(card.tags),
    snippet: card.snippet.trim(),
    translation: card.translation.trim(),
    contextNote: card.contextNote.trim(),
    headline: "",
    spoken: "",
    dedupeKey: "",
  };
  prepared.headline = headlineOf(prepared);
  prepared.spoken = cardSpokenText(prepared);
  prepared.dedupeKey = dedupeKeyForCard(prepared);
  return prepared;
}

export function markSaved<T extends { dedupeKey: string }>(
  suggestions: readonly T[],
  savedKeys: ReadonlySet<string>,
): Array<T & { saved: boolean }> {
  const seen = new Set(savedKeys);
  return suggestions.map((suggestion) => {
    const saved = seen.has(suggestion.dedupeKey);
    if (!saved) seen.add(suggestion.dedupeKey);
    return { ...suggestion, saved };
  });
}

function headlineOf(card: {
  type: CardType;
  lemma: string;
  pattern: string;
  text: string;
}): string {
  if (card.type === "vocab") return card.lemma;
  if (card.type === "grammar") return card.pattern;
  return card.text;
}

function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const parsed: string[] = [];
  for (const tag of tags) {
    const value = tag.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    parsed.push(value);
    if (parsed.length >= 8) break;
  }
  return parsed;
}
