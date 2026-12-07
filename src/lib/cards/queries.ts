import "server-only";

import type { LibraryCard, LibraryContext } from "@/lib/cards/library";
import { isCardType, type CardType } from "@/lib/cards/types";
import { weightForCard, type LookupWeightRow } from "@/lib/lookup/rank";
import { createClient } from "@/lib/supabase/server";

export type { LibraryCard, LibraryContext };

export async function listCards(
  type: CardType | null,
): Promise<{ cards: LibraryCard[]; error: string | null }> {
  const supabase = await createClient();
  let query = supabase
    .from("card")
    .select(
      "id, type, lemma, reading, pattern, text, meaning_zh, notes, tags, created_at",
    )
    .order("created_at", { ascending: false });
  if (type) query = query.eq("type", type);

  const { data, error } = await query;
  if (error) return { cards: [], error: "卡片沒有載入成功。" };
  const rows = data ?? [];
  if (rows.length === 0) return { cards: [], error: null };

  const { data: lookupRows, error: lookupError } = await supabase
    .from("word_lookup")
    .select("card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at");
  if (lookupError) return { cards: [], error: "卡片沒有載入成功。" };
  const weights: LookupWeightRow[] = (lookupRows ?? []).map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? "grammar" : "vocab",
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));

  const { data: contextRows, error: contextError } = await supabase
    .from("card_context")
    .select("id, card_id, snippet, translation, note, created_at")
    .in(
      "card_id",
      rows.map((row) => row.id),
    )
    .order("created_at", { ascending: true });
  if (contextError) return { cards: [], error: "卡片沒有載入成功。" };

  const byCard = new Map<string, LibraryContext[]>();
  for (const context of contextRows ?? []) {
    const list = byCard.get(context.card_id) ?? [];
    list.push({
      id: context.id,
      snippet: context.snippet,
      translation: context.translation,
      note: context.note,
      createdAt: context.created_at,
    });
    byCard.set(context.card_id, list);
  }

  const cards: LibraryCard[] = [];
  for (const row of rows) {
    if (!isCardType(row.type)) continue;
    cards.push({
      id: row.id,
      type: row.type,
      lemma: row.lemma,
      reading: row.reading,
      pattern: row.pattern,
      text: row.text,
      meaningZh: row.meaning_zh,
      notes: row.notes,
      tags: row.tags ?? [],
      createdAt: row.created_at,
      lookupCount: weightForCard(row, weights).lookupCount,
      contexts: byCard.get(row.id) ?? [],
    });
  }
  return { cards, error: null };
}
