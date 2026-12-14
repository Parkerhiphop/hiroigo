"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  formDedupeKey,
  cardFormFromFormData,
  fieldErrors,
  parseTags,
} from "@/lib/cards/schema";
import type { CardForm } from "@/lib/cards/schema";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type CardActionState =
  | null
  | { status: "invalid"; message: string; fieldErrors: Record<string, string> }
  | { status: "error"; message: string }
  | { status: "duplicate"; cardId: string };

export async function submitCard(
  _previous: CardActionState,
  formData: FormData,
): Promise<CardActionState> {
  const intent = String(formData.get("intent") ?? "save");
  if (intent === "add-context") return addContext(formData);
  return saveCard(formData);
}

async function saveCard(formData: FormData): Promise<CardActionState> {
  const parsed = cardFormFromFormData(formData);
  if (!parsed.success) {
    return {
      status: "invalid",
      message: "還有欄位要補。",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const card = parsed.data;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const key = formDedupeKey(card);
  const { data: existing, error: lookupError } = await supabase
    .from("card")
    .select("id")
    .eq("dedupe_key", key)
    .maybeSingle();
  if (lookupError) return { status: "error", message: "沒有查到是否已收藏。" };
  if (existing) return { status: "duplicate", cardId: existing.id };

  const { data: deck, error: deckError } = await supabase
    .from("deck")
    .select("id")
    .eq("is_default", true)
    .maybeSingle();
  if (deckError || !deck) {
    return { status: "error", message: "還沒有預設牌組。請重新登入一次。" };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("card")
    .insert(cardInsert(userId, deck.id, key, card))
    .select("id")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      const { data: again } = await supabase
        .from("card")
        .select("id")
        .eq("dedupe_key", key)
        .maybeSingle();
      if (again) return { status: "duplicate", cardId: again.id };
    }
    return { status: "error", message: "卡片沒有存成功。" };
  }

  if (card.snippet) {
    const { error: contextError } = await supabase.from("card_context").insert({
      user_id: userId,
      card_id: inserted.id,
      snippet: card.snippet,
      translation: emptyToNull(card.translation),
      note: emptyToNull(card.contextNote),
    });
    if (contextError)
      return { status: "error", message: "卡片已建立，但例句沒有存成功。" };
  }

  revalidatePath("/cards", "layout");
  redirect("/cards");
}

async function addContext(formData: FormData): Promise<CardActionState> {
  const cardId = String(formData.get("cardId") ?? "");
  if (!cardId) return { status: "error", message: "找不到已收藏的卡片。" };

  const parsed = cardFormFromFormData(formData);
  if (!parsed.success) {
    return {
      status: "invalid",
      message: "還有欄位要補。",
      fieldErrors: fieldErrors(parsed.error),
    };
  }
  if (!parsed.data.snippet) {
    return { status: "error", message: "先寫一句例句，才加得進這張卡片。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { data: owned, error: ownedError } = await supabase
    .from("card")
    .select("id")
    .eq("id", cardId)
    .maybeSingle();
  if (ownedError || !owned) return { status: "error", message: "找不到已收藏的卡片。" };

  const { error } = await supabase.from("card_context").insert({
    user_id: userId,
    card_id: owned.id,
    snippet: parsed.data.snippet,
    translation: emptyToNull(parsed.data.translation),
    note: emptyToNull(parsed.data.contextNote),
  });
  if (error) return { status: "error", message: "例句沒有加成功。" };

  revalidatePath("/cards", "layout");
  redirect("/cards");
}

function cardInsert(userId: string, deckId: string, dedupeKey: string, card: CardForm) {
  return {
    user_id: userId,
    deck_id: deckId,
    type: card.type,
    dedupe_key: dedupeKey,
    lemma: card.type === "vocab" ? card.lemma : null,
    reading: card.type === "vocab" ? card.reading : null,
    pattern: card.type === "grammar" ? card.pattern : null,
    text: card.type === "sentence" ? card.text : null,
    meaning_zh: card.meaningZh,
    notes: emptyToNull(card.notes),
    tags: parseTags(card.tags),
    dict_entry_id: null,
  };
}

function emptyToNull(value: string): string | null {
  return value ? value : null;
}
