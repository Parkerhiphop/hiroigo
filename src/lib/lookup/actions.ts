"use server";

import { revalidatePath } from "next/cache";

import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { searchDictionaryForms } from "@/lib/dictionary/queries";
import type { DictionaryMatch } from "@/lib/dictionary/lookup";
import { isCardType } from "@/lib/cards/types";
import { bumpLookupRow } from "@/lib/lookup/bump";
import {
  buildCardLookup,
  matchLookupForms,
  CARD_LOOKUP_COLUMNS,
  LOOKUP_WEIGHT_COLUMNS,
  type LookupMatch,
  type LookupPatch,
} from "@/lib/lookup/index";
import { readLookupIndex, readLookupVersions } from "@/lib/lookup/index-queries";
import { normalizeJapaneseInput } from "@/lib/kanji/japanese";
import { isLookupQuery } from "@/lib/lookup/rank";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type { LookupMatch } from "@/lib/lookup/index";
export type LookupResult = {
  matches: LookupMatch[];
  dictionary: DictionaryMatch[];
  dictionaryQuery?: string;
  convertedQuery?: string;
};

export async function searchLookup(
  query: string,
  base: string | null = null,
): Promise<LookupResult> {
  const trimmed = query.trim();
  if (!isLookupQuery(trimmed)) return { matches: [], dictionary: [] };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { matches: [], dictionary: [] };

  const [cards, lookups] = await Promise.all([
    selectAll(supabase.from("card").select(CARD_LOOKUP_COLUMNS), [{ column: "id" }]),
    selectAll(supabase.from("word_lookup").select(LOOKUP_WEIGHT_COLUMNS), [
      { column: "id" },
    ]),
  ]);
  if (cards.error) throw new Error("Card lookup failed.");
  const match = buildCardLookup({ cards: cards.data, lookups: lookups.data ?? [] });
  const converted = normalizeJapaneseInput(trimmed);
  const baseQuery = usableBase(base, converted);
  const direct = matchLookupForms(match, trimmed, converted);
  if (direct.matches.length) return { ...direct, dictionary: [] };
  if (baseQuery) {
    const matches = match(baseQuery);
    if (matches.length) {
      return {
        matches,
        dictionary: [],
        convertedQuery: converted !== trimmed ? converted : undefined,
      };
    }
  }
  return lookupDictionaryForms(supabase, trimmed, converted, baseQuery);
}

function usableBase(base: string | null, converted: string) {
  return base && base !== converted && isLookupQuery(base) ? base : null;
}

async function lookupDictionaryForms(
  supabase: Awaited<ReturnType<typeof createClient>>,
  original: string,
  converted: string,
  base: string | null,
): Promise<LookupResult> {
  const result = await searchDictionaryForms(supabase, converted, base);
  if (converted === original) return result;
  if (result.dictionary.length) return { ...result, convertedQuery: converted };
  return searchDictionaryForms(supabase, original, null);
}

export async function lookupVersions(userId: string) {
  const supabase = await createClient();
  if ((await getUserId(supabase)) !== userId || !userId) throw new Error("Unauthorized.");
  return readLookupVersions(supabase, userId);
}

export async function downloadLookupIndex(userId: string) {
  const supabase = await createClient();
  if ((await getUserId(supabase)) !== userId || !userId) throw new Error("Unauthorized.");
  return readLookupIndex(supabase, userId);
}

export async function lookupDictionary(
  query: string,
  base: string | null,
): Promise<LookupResult> {
  const supabase = await createClient();
  if (!(await getUserId(supabase)) || !isLookupQuery(query)) {
    return { matches: [], dictionary: [], dictionaryQuery: query };
  }
  const original = query.trim();
  const converted = normalizeJapaneseInput(original);
  return lookupDictionaryForms(
    supabase,
    original,
    converted,
    usableBase(base, converted),
  );
}

export async function openLookupCard(
  cardId: string,
): Promise<{ ok: true; patch?: LookupPatch } | { ok: false; message: string }> {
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
    const row = await bumpLookupRow(supabase, {
      kind,
      lemmaKey,
      readingKey,
      cardId: card.id,
    });
    if (row) revalidatePath("/history");
    revalidatePath("/");
    revalidatePath(`/cards/${card.id}`);
    if (row)
      return {
        ok: true,
        patch: {
          userId,
          lookups: [
            {
              card_id: row.card_id,
              kind: row.kind,
              lemma_key: row.lemma_key,
              reading_key: row.reading_key,
              lookup_count: row.lookup_count,
              last_looked_up_at: row.last_looked_up_at,
            },
          ],
        },
      };
  }
  return { ok: true };
}
