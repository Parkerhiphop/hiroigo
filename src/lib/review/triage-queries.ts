import "server-only";

import { isCardId } from "@/lib/cards/id";
import { isCardType } from "@/lib/cards/types";
import type { TriageCard, TriageFilter } from "@/lib/review/triage";
import { createClient } from "@/lib/supabase/server";

export const TRIAGE_BATCH = 20;

/** Never-reviewed cards in the filter, oldest first, and how many there are. */
export async function loadTriageCards(
  filter: TriageFilter,
  limit = TRIAGE_BATCH,
): Promise<{ cards: TriageCard[]; total: number }> {
  const supabase = await createClient();
  const ids = filter.ids?.filter(isCardId) ?? null;
  const { data: rows, error } = await supabase.rpc("triage_cards", {
    p_tag: filter.tag ?? undefined,
    p_level: filter.level ?? undefined,
    p_type: filter.type ?? undefined,
    p_card_ids: ids ?? undefined,
    p_limit: limit,
  });
  if (error) throw error;
  if (!rows || rows.length === 0) return { cards: [], total: 0 };
  const order = rows.map(({ id }) => id);
  const [cards, contexts] = await Promise.all([
    supabase
      .from("card")
      .select("id, type, lemma, reading, pattern, text, meaning_zh, jlpt_level")
      .in("id", order),
    supabase
      .from("card_context")
      .select("card_id, snippet, created_at")
      .in("card_id", order)
      .order("created_at"),
  ]);
  if (cards.error) throw cards.error;
  if (contexts.error) throw contexts.error;
  const example = new Map<string, string>();
  for (const context of contexts.data) {
    if (!example.has(context.card_id)) example.set(context.card_id, context.snippet);
  }
  const byId = new Map(cards.data.map((card) => [card.id, card]));
  const result: TriageCard[] = [];
  for (const id of order) {
    const card = byId.get(id);
    if (!card || !isCardType(card.type)) continue;
    result.push({
      id,
      type: card.type,
      front: card.lemma ?? card.pattern ?? card.text ?? "",
      reading: card.type === "vocab" ? card.reading : null,
      level: card.jlpt_level,
      meaning: card.meaning_zh,
      example: example.get(id) ?? null,
    });
  }
  return { cards: result, total: rows[0].total };
}
