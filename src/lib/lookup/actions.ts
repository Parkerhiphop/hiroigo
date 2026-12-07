"use server";

import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { lookupKeyId } from "@/lib/lookup/keys";
import { cardSpokenText } from "@/lib/cards/spoken";
import { isCardType, type CardType } from "@/lib/cards/types";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import {
  isLookupQuery,
  rankLookupMatches,
  weightForCard,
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

export type OpenedLookup = {
  cardId: string;
  headline: string;
  reading: string | null;
  meaning: string | null;
  example: string | null;
  translation: string | null;
  lookupCount: number;
  spoken: string;
};

export async function searchLookup(query: string): Promise<LookupMatch[]> {
  const trimmed = query.trim();
  if (!isLookupQuery(trimmed)) return [];
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return [];

  const [{ data: cards, error }, { data: lookups }] = await Promise.all([
    selectAll(
      supabase.from("card").select("id, type, lemma, reading, pattern, text, meaning_zh"),
      [{ column: "id" }],
    ),
    selectAll(
      supabase
        .from("word_lookup")
        .select("card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at"),
      [{ column: "id" }],
    ),
  ]);
  if (error || !cards) return [];
  const rows = weightRows(lookups ?? []);
  const ranked: LookupCard[] = [];
  for (const card of cards) {
    if (!isCardType(card.type)) continue;
    const weight = weightForCard(card, rows);
    ranked.push({
      id: card.id,
      type: card.type,
      lemma: card.lemma,
      reading: card.reading,
      pattern: card.pattern,
      text: card.text,
      meaningZh: card.meaning_zh,
      lookupCount: weight.lookupCount,
      lastLookedUpAt: weight.lastLookedUpAt,
    });
  }
  return rankLookupMatches(ranked, trimmed)
    .slice(0, 8)
    .map((card) => ({
      cardId: card.id,
      type: card.type,
      headline: card.lemma || card.pattern || card.text || "",
      reading: card.reading,
      meaning: card.meaningZh,
      lookupCount: card.lookupCount,
    }));
}

export async function openLookupCard(
  cardId: string,
): Promise<{ ok: true; card: OpenedLookup } | { ok: false; message: string }> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const { data: card, error } = await supabase
    .from("card")
    .select("id, type, lemma, reading, pattern, text, meaning_zh")
    .eq("id", cardId)
    .maybeSingle();
  if (error || !card || !isCardType(card.type)) {
    return { ok: false, message: "找不到這張卡片。" };
  }
  const { data: context } = await supabase
    .from("card_context")
    .select("snippet, translation")
    .eq("card_id", cardId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const grammar = card.type === "grammar";
  const lemmaKey = grammar
    ? canonicalizeGrammarPattern(card.pattern ?? "")
    : normalizeLemma(card.lemma || card.text || "");
  const readingKey = grammar ? "" : normalizeReading(card.reading ?? "");
  const kind = grammar ? "grammar" : "vocab";
  let lookupCount = 0;
  if (lemmaKey) {
    const counts = await bumpLookupKeys(supabase, [
      { kind, lemmaKey, readingKey, cardId: card.id },
    ]);
    lookupCount = counts.get(lookupKeyId({ kind, lemmaKey, readingKey })) ?? 0;
  }

  return {
    ok: true,
    card: {
      cardId: card.id,
      headline: card.lemma || card.pattern || card.text || "",
      reading: card.reading,
      meaning: card.meaning_zh,
      example: context?.snippet ?? null,
      translation: context?.translation ?? null,
      lookupCount,
      spoken: cardSpokenText(card),
    },
  };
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
