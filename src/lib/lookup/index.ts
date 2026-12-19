import { isCardType, type CardType } from "@/lib/cards/types";
import {
  buildLookupWeightIndex,
  cardMatchesLookup,
  compareLookupRank,
  isLookupQuery,
  type LookupCard,
} from "@/lib/lookup/rank";

export * from "@/lib/lookup/index-payload";
import type {
  LookupIndex,
  LookupPatch,
  IndexWeight,
  Version,
} from "@/lib/lookup/index-payload";
export type LookupMatch = {
  cardId: string;
  type: CardType;
  headline: string;
  reading: string | null;
  meaning: string | null;
  lookupCount: number;
};

export function sameVersion(a: Version, b: Version) {
  return a.count === b.count && a.latest === b.latest;
}

export function buildCardLookup(index: Pick<LookupIndex, "cards" | "lookups">) {
  const weightFor = buildLookupWeightIndex(
    index.lookups.map((row) => ({
      cardId: row.card_id,
      kind: row.kind === "grammar" ? "grammar" : "vocab",
      lemmaKey: row.lemma_key,
      readingKey: row.reading_key,
      lookupCount: row.lookup_count,
      lastLookedUpAt: row.last_looked_up_at,
    })),
  );
  const cards = index.cards.flatMap((card): LookupCard[] => {
    if (!isCardType(card.type)) return [];
    const candidate = { ...card, type: card.type, meaningZh: card.meaning_zh };
    return [{ ...candidate, ...weightFor(candidate) }];
  });
  return (query: string): LookupMatch[] => {
    if (!isLookupQuery(query)) return [];
    return cards
      .filter((card) => cardMatchesLookup(card, query))
      .sort(compareLookupRank)
      .slice(0, 8)
      .map((card) => ({
        cardId: card.id,
        type: card.type,
        headline: card.lemma || card.pattern || card.text || "",
        reading: card.reading,
        meaning: card.meaningZh,
        lookupCount: card.lookupCount,
      }));
  };
}

export function applyLookupPatch(index: LookupIndex, patch: LookupPatch): LookupIndex {
  const cards = new Map(index.cards.map((card) => [card.id, card]));
  const key = (row: IndexWeight) =>
    JSON.stringify([row.kind, row.lemma_key, row.reading_key]);
  const lookups = new Map(index.lookups.map((row) => [key(row), row]));
  for (const card of patch.cards ?? []) cards.set(card.id, card);
  for (const row of patch.lookups ?? []) lookups.set(key(row), row);
  // Keep the last full snapshot's versions. A later version check can detect
  // concurrent changes on another device even after a local mutation.
  return { ...index, cards: [...cards.values()], lookups: [...lookups.values()] };
}
