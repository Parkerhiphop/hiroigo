import { dedupeKeyForCard, normalizeLemma, normalizeReading } from "@/lib/cards/dedupe";
import { INPUT_KEY, SOURCE_KEY } from "./history-rules";

type Card = { id: string; type: string; lemma?: string | null; dedupe_key: string };
type Lookup = {
  card_id: string | null;
  kind: string;
  lemma_key: string;
  reading_key: string;
  text?: string;
};

/** Index the user's cards once for both history and focused review. */
export function savedLookupMatcher(cards: readonly Card[], includeSentences = false) {
  const ids = new Set(cards.map((card) => card.id));
  const byKey = new Map(
    cards.map((card) => [`${card.type}:${card.dedupe_key}`, card.id]),
  );
  const byLemma = new Map<string, string[]>();
  for (const card of cards) {
    if (card.type !== "vocab" || !card.lemma) continue;
    const lemma = normalizeLemma(card.lemma);
    const matches = byLemma.get(lemma) ?? [];
    matches.push(card.id);
    byLemma.set(lemma, matches);
  }
  return (lookup: Lookup): string[] => {
    if (lookup.reading_key === INPUT_KEY || lookup.reading_key === SOURCE_KEY) {
      if (!includeSentences || lookup.text === undefined) return [];
      const key = dedupeKeyForCard({ type: "sentence", text: lookup.text });
      const id = byKey.get(`sentence:${key}`);
      return id ? [id] : [];
    }
    const matches = new Set<string>();
    if (lookup.card_id && ids.has(lookup.card_id)) matches.add(lookup.card_id);
    if (lookup.kind === "vocab" && !normalizeReading(lookup.reading_key)) {
      for (const id of byLemma.get(normalizeLemma(lookup.lemma_key)) ?? [])
        matches.add(id);
    } else {
      const key =
        lookup.kind === "grammar"
          ? dedupeKeyForCard({ type: "grammar", pattern: lookup.lemma_key })
          : dedupeKeyForCard({
              type: "vocab",
              lemma: lookup.lemma_key,
              reading: lookup.reading_key,
            });
      const id = byKey.get(`${lookup.kind}:${key}`);
      if (id) matches.add(id);
    }
    return [...matches];
  };
}
