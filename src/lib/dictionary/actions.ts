"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { resolveAiProvider } from "@/lib/ai/resolve-provider";
import { logAnalyzeUsage } from "@/lib/ai/usage";
import { dedupeKeyForCard, normalizeLemma, normalizeReading } from "@/lib/cards/dedupe";
import {
  cardFormFromFormData,
  fieldErrors,
  formDedupeKey,
  type CardForm,
} from "@/lib/cards/schema";
import { dictionarySensesSchema, enrichDictionaryCard } from "@/lib/dictionary/enrich";
import { DICTIONARY_COLUMNS, dictionaryHeadword } from "@/lib/dictionary/queries";
import { readCardPatch } from "@/lib/lookup/index-queries";
import type { LookupPatch } from "@/lib/lookup/index-payload";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type DictionaryCardState =
  | null
  | { status: "manual" }
  | { status: "invalid"; fieldErrors: Record<string, string> }
  | { status: "error"; message: string }
  | { status: "added" | "duplicate"; cardId: string; patch?: LookupPatch };

export async function saveDictionaryCard(
  entryId: string,
  query: string | { writing: string; reading: string },
  previous: DictionaryCardState,
  formData: FormData,
): Promise<DictionaryCardState> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const writing = typeof query === "string" ? query : query?.writing;
  const reading = typeof query === "string" ? "" : query?.reading;
  if (
    !z.uuid().safeParse(entryId).success ||
    !z.string().max(200).safeParse(writing).success ||
    !z.string().max(200).safeParse(reading).success
  ) {
    return { status: "error", message: "找不到這個字典條目。" };
  }
  if (previous?.status === "added" || previous?.status === "duplicate") return previous;

  const { data: entry, error } = await supabase
    .from("dict_entry")
    .select(DICTIONARY_COLUMNS)
    .eq("id", entryId)
    .maybeSingle();
  if (error || !entry) return { status: "error", message: "找不到這個字典條目。" };

  const headword = dictionaryHeadword(
    entry,
    writing.normalize("NFKC"),
    normalizeReading(reading),
  );
  const isManual = formData.get("manual") === "1";
  const fields = new FormData();
  fields.set("type", "vocab");
  fields.set("lemma", headword.writing);
  fields.set("reading", headword.reading);

  if (isManual) {
    for (const field of MANUAL_FIELDS) {
      fields.set(field, String(formData.get(field) ?? ""));
    }
  } else {
    const key = dedupeKeyForCard({
      type: "vocab",
      lemma: headword.writing,
      reading: headword.reading,
    });
    const [byKey, byEntry] = await Promise.all([
      supabase.from("card").select("id").eq("dedupe_key", key).maybeSingle(),
      supabase
        .from("card")
        .select("id")
        .eq("dict_entry_id", entry.id)
        .order("id")
        .limit(1)
        .maybeSingle(),
    ]);
    const existing = byKey.data ?? byEntry.data;
    if (existing)
      return {
        status: "duplicate",
        cardId: existing.id,
        patch: await readCardPatch(supabase, existing.id, userId),
      };
    if (byKey.error || byEntry.error)
      return { status: "error", message: "沒有查到是否已收藏。" };

    const senses = dictionarySensesSchema.safeParse(entry.senses);
    const resolved = resolveAiProvider();
    if (!senses.success || !resolved.ok) return { status: "manual" };
    const result = await enrichDictionaryCard(
      resolved.provider,
      { ...headword, senses: senses.data },
      (usage) => logAnalyzeUsage(supabase, userId, usage, resolved.provider),
      userId,
    );
    if (!result.ok) return { status: "manual" };
    for (const [field, value] of Object.entries(result.data)) fields.set(field, value);
  }

  const parsed = cardFormFromFormData(fields);
  if (!parsed.success) {
    return isManual
      ? { status: "invalid", fieldErrors: fieldErrors(parsed.error) }
      : { status: "manual" };
  }
  return saveVocabCard(supabase, userId, entry.id, parsed.data);
}

/** R1.6: a card typed by hand when neither the user's cards nor JMdict match. */
export async function saveManualCard(
  previous: DictionaryCardState,
  formData: FormData,
): Promise<DictionaryCardState> {
  if (previous?.status === "added" || previous?.status === "duplicate") return previous;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const fields = new FormData();
  fields.set("type", "vocab");
  for (const field of MANUAL_FIELDS) fields.set(field, String(formData.get(field) ?? ""));
  const parsed = cardFormFromFormData(fields);
  if (!parsed.success)
    return { status: "invalid", fieldErrors: fieldErrors(parsed.error) };
  return saveVocabCard(supabase, userId, null, parsed.data);
}

const MANUAL_FIELDS = [
  "lemma",
  "reading",
  "meaningZh",
  "snippet",
  "translation",
] as const;

async function saveVocabCard(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  entryId: string | null,
  card: CardForm,
): Promise<DictionaryCardState> {
  if (card.type !== "vocab") return { status: "error", message: "卡片沒有存成功。" };
  const { data: saved, error: saveError } = await supabase
    .rpc("save_dictionary_card", {
      // Generated types mark every argument required; the function accepts null
      // for a manual card and then dedupes on dedupe_key alone.
      p_entry_id: entryId as string,
      p_dedupe_key: formDedupeKey(card),
      p_lemma: card.lemma,
      p_reading: card.reading,
      p_meaning: card.meaningZh,
      p_snippet: card.snippet,
      p_translation: card.translation,
      p_lemma_key: normalizeLemma(card.lemma),
      p_reading_key: normalizeReading(card.reading),
    })
    .single();
  if (saveError || !saved) return { status: "error", message: "卡片沒有存成功。" };
  if (saved.duplicate)
    return {
      status: "duplicate",
      cardId: saved.card_id,
      patch: await readCardPatch(supabase, saved.card_id, userId),
    };
  revalidatePath("/");
  revalidatePath("/cards", "layout");
  return {
    status: "added",
    cardId: saved.card_id,
    patch: await readCardPatch(supabase, saved.card_id, userId),
  };
}
