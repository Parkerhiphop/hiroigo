"use server";

import { revalidatePath } from "next/cache";

import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { searchDictionary } from "@/lib/dictionary/queries";
import type { DictionaryMatch } from "@/lib/dictionary/lookup";
import { isCardType, type CardType } from "@/lib/cards/types";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import {
  cardMatchesLookup,
  isLookupQuery,
  compareLookupRank,
  buildLookupWeightIndex,
  type LookupCard,
  type LookupWeightRow,
} from "@/lib/lookup/rank";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type LookupMatch = {
  cardId: string;
  type: CardType;
  headline: string;
  reading: string | null;
  meaning: string | null;
  lookupCount: number;
};

export type LookupResult = { matches: LookupMatch[]; dictionary: DictionaryMatch[] };

export async function searchLookup(query: string): Promise<LookupResult> {
  const trimmed = query.trim();
  if (!isLookupQuery(trimmed)) return { matches: [], dictionary: [] };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { matches: [], dictionary: [] };

  const { data: cards, error } = await selectAll(
    supabase.from("card").select("id, type, lemma, reading, pattern, text, meaning_zh"),
    [{ column: "id" }],
  );
  if (error) throw new Error("Card lookup failed.");
  const matching = cards.flatMap((card): LookupCard[] => {
    if (!isCardType(card.type)) return [];
    const candidate = {
      id: card.id,
      type: card.type,
      lemma: card.lemma,
      reading: card.reading,
      pattern: card.pattern,
      text: card.text,
      meaningZh: card.meaning_zh,
      lookupCount: 0,
      lastLookedUpAt: null,
    };
    return cardMatchesLookup(candidate, trimmed) ? [candidate] : [];
  });
  if (matching.length === 0) {
    return { matches: [], dictionary: await searchDictionary(supabase, trimmed) };
  }

  const { data: lookups } = await selectAll(
    supabase
      .from("word_lookup")
      .select("card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at"),
    [{ column: "id" }],
  );
  const weightFor = buildLookupWeightIndex(weightRows(lookups ?? []));
  const matches = matching
    .map((card) => ({ ...card, ...weightFor(card) }))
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
  return { matches, dictionary: [] };
}

export async function openLookupCard(
  cardId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const { data: card, error } = await supabase
    .from("card")
    .select("id, type, lemma, reading, pattern, text")
    .eq("id", cardId)
    .maybeSingle();
  if (error || !card || !isCardType(card.type)) {
    return { ok: false, message: "找不到這張卡片。" };
  }
  const grammar = card.type === "grammar";
  const lemmaKey = grammar
    ? canonicalizeGrammarPattern(card.pattern ?? "")
    : normalizeLemma(card.lemma || card.text || "");
  const readingKey = grammar ? "" : normalizeReading(card.reading ?? "");
  const kind = grammar ? "grammar" : "vocab";
  if (lemmaKey) {
    await bumpLookupKeys(supabase, [{ kind, lemmaKey, readingKey, cardId: card.id }]);
    revalidatePath("/");
    revalidatePath(`/cards/${card.id}`);
  }
  return { ok: true };
}

function weightRows(
  rows: readonly {
    card_id: string | null;
    kind: string;
    lemma_key: string;
    reading_key: string;
    lookup_count: number;
    last_looked_up_at: string;
  }[],
): LookupWeightRow[] {
  return rows.map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? "grammar" : "vocab",
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));
}
