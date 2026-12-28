import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import type { CardType } from "@/lib/cards/types";

export const LOOKUP_QUERY_MAX = 20;

export type LookupCard = {
  id: string;
  type: CardType;
  lemma: string | null;
  reading: string | null;
  pattern: string | null;
  text: string | null;
  meaningZh: string | null;
  lookupCount: number;
  lastLookedUpAt: string | null;
};

const SENTENCE_MARK = /[。！？!?]/u;

/**
 * A single line of at most 20 characters, without sentence punctuation,
 * uses the saved-card dropdown. A period makes it a sentence even when it
 * is shorter than that: the local-analysis example is 15 characters.
 */
export function isLookupQuery(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes("\n") || SENTENCE_MARK.test(trimmed)) return false;
  return [...trimmed].length <= LOOKUP_QUERY_MAX;
}

export function cardMatchesLookup(card: LookupCard, query: string): boolean {
  const lemmaQuery = normalizeLemma(query.trim());
  const readingQuery = normalizeReading(query.trim());
  if (!lemmaQuery) return false;
  const fields = [card.lemma, card.reading, card.meaningZh, card.pattern, card.text];
  return fields.some((field) => {
    if (!field) return false;
    return (
      normalizeLemma(field).includes(lemmaQuery) ||
      normalizeReading(field).includes(readingQuery)
    );
  });
}

/** Higher lookup count first, then a more recent lookup. Due dates are not compared. */
export function compareLookupRank(a: LookupCard, b: LookupCard): number {
  if (a.lookupCount !== b.lookupCount) return b.lookupCount - a.lookupCount;
  const lookedA = a.lastLookedUpAt ?? "";
  const lookedB = b.lastLookedUpAt ?? "";
  if (lookedA !== lookedB) return lookedB.localeCompare(lookedA);
  const nameA = a.lemma || a.pattern || a.text || "";
  const nameB = b.lemma || b.pattern || b.text || "";
  return nameA.localeCompare(nameB, "ja") || a.id.localeCompare(b.id);
}

export function rankLookupMatches(
  cards: readonly LookupCard[],
  query: string,
): LookupCard[] {
  return cards.filter((card) => cardMatchesLookup(card, query)).sort(compareLookupRank);
}

/** Null when the word has never been looked up. Callers show this text alone. */
export type LookupWeightRow = {
  cardId: string | null;
  lemmaKey: string;
  readingKey: string;
  lookupCount: number;
  lastLookedUpAt: string;
  kind?: "vocab" | "grammar";
};

export function rowMatchesCard(
  row: Pick<LookupWeightRow, "kind" | "lemmaKey" | "readingKey">,
  card: {
    type: CardType;
    lemma: string | null;
    reading: string | null;
    pattern?: string | null;
  },
): boolean {
  const kind = row.kind ?? "vocab";
  if (card.type === "grammar") {
    if (kind !== "grammar" || !card.pattern) return false;
    return (
      row.lemmaKey === canonicalizeGrammarPattern(card.pattern) && row.readingKey === ""
    );
  }
  if (kind !== "vocab" || card.type !== "vocab" || !card.lemma) return false;
  if (row.lemmaKey !== normalizeLemma(card.lemma)) return false;
  const reading = normalizeReading(card.reading ?? "");
  return row.readingKey === "" || row.readingKey === reading;
}

/** Badge count for a saved card. A linked row wins; otherwise the lemma or pattern key. */
export function weightForCard(
  card: {
    id: string;
    type: CardType;
    lemma: string | null;
    reading: string | null;
    pattern?: string | null;
  },
  rows: readonly LookupWeightRow[],
): { lookupCount: number; lastLookedUpAt: string | null } {
  const linked = rows.filter((row) => row.cardId === card.id);
  const pool =
    linked.length > 0 ? linked : rows.filter((row) => rowMatchesCard(row, card));
  const best = pool
    .slice()
    .sort(
      (a, b) =>
        b.lookupCount - a.lookupCount || b.lastLookedUpAt.localeCompare(a.lastLookedUpAt),
    )[0];
  if (!best) return { lookupCount: 0, lastLookedUpAt: null };
  return { lookupCount: best.lookupCount, lastLookedUpAt: best.lastLookedUpAt };
}

export function lookupBadgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return `查 ${count}`;
}

type WeightCard = Parameters<typeof weightForCard>[0];
type Weight = ReturnType<typeof weightForCard>;

/**
 * Same result as `weightForCard` for every card, without scanning every row
 * per card: rows are grouped once by linked card and by lemma or pattern key.
 */
export function buildLookupWeightIndex(
  rows: readonly LookupWeightRow[],
): (card: WeightCard) => Weight {
  const byCard = new Map<string, LookupWeightRow[]>();
  const byKey = new Map<string, LookupWeightRow[]>();
  for (const row of rows) {
    if (row.cardId) push(byCard, row.cardId, row);
    push(byKey, `${row.kind ?? "vocab"}\u0000${row.lemmaKey}`, row);
  }

  return (card) => {
    const linked = byCard.get(card.id);
    const pool =
      linked && linked.length > 0
        ? linked
        : (byKey.get(weightKey(card)) ?? []).filter((row) => rowMatchesCard(row, card));
    // Matches the stable sort in `weightForCard`: the first row wins a full tie.
    let best: LookupWeightRow | null = null;
    for (const row of pool) {
      if (
        !best ||
        row.lookupCount > best.lookupCount ||
        (row.lookupCount === best.lookupCount &&
          row.lastLookedUpAt.localeCompare(best.lastLookedUpAt) > 0)
      ) {
        best = row;
      }
    }
    if (!best) return { lookupCount: 0, lastLookedUpAt: null };
    return { lookupCount: best.lookupCount, lastLookedUpAt: best.lastLookedUpAt };
  };
}

function weightKey(card: WeightCard): string {
  if (card.type === "grammar") {
    return `grammar\u0000${card.pattern ? canonicalizeGrammarPattern(card.pattern) : ""}`;
  }
  return `vocab\u0000${card.lemma ? normalizeLemma(card.lemma) : ""}`;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
