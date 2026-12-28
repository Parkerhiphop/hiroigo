"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  saveDictionaryCard,
  saveManualCard,
  type DictionaryCardState,
} from "@/lib/dictionary/actions";
import type { DictionaryMatch } from "@/lib/dictionary/lookup";
import { searchHistoryDictionary } from "@/lib/dictionary/queries";
import { toJapaneseKanji } from "@/lib/kanji/japanese";
import { readSavedMatcher } from "@/lib/lookup/history";
import { INPUT_KEY, SOURCE_KEY } from "@/lib/lookup/history-rules";
import { guessReading } from "@/lib/cards/reading-guess";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type HistorySaveResult =
  | { status: "added" | "duplicate"; cardId: string }
  | { status: "candidates"; entries: DictionaryMatch[] }
  | { status: "manual"; writing: string; reading: string; entryId?: string }
  | { status: "skipped" }
  | { status: "invalid"; fieldErrors: Record<string, string> }
  | { status: "error"; message: string };

const failure = (): HistorySaveResult => ({
  status: "error",
  message: "沒有存成功，再按一次「＋」。",
});

async function readOwnedLookup(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return null;
  const { data, error } = await supabase
    .from("word_lookup")
    .select("id, kind, lemma_key, reading_key, card_id")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("kind", "vocab")
    .not("reading_key", "in", `(${INPUT_KEY},${SOURCE_KEY})`)
    .maybeSingle();
  return error || !data ? null : { supabase, row: data };
}

type OwnedLookup = NonNullable<Awaited<ReturnType<typeof readOwnedLookup>>>;

async function linkResult(
  { supabase, row }: OwnedLookup,
  result: DictionaryCardState,
): Promise<HistorySaveResult> {
  if (result?.status === "added" || result?.status === "duplicate") {
    const { data, error } = await supabase
      .from("word_lookup")
      .update({ card_id: result.cardId })
      .eq("id", row.id)
      .select("id")
      .maybeSingle();
    if (error || !data) return failure();
    revalidatePath("/review");
    revalidatePath("/history");
    return { status: result.status, cardId: result.cardId };
  }
  if (result?.status === "invalid") return result;
  return failure();
}

export async function saveHistoryLookup(
  id: string,
  batch = false,
  entryId?: string,
): Promise<HistorySaveResult> {
  try {
    const owned = await readOwnedLookup(id);
    if (!owned) return failure();
    const { supabase, row } = owned;
    const match = await readSavedMatcher(supabase);
    if (!match) return failure();
    const writing = toJapaneseKanji(row.lemma_key);
    const existing =
      match({ ...row, lemma_key: writing })[0] ??
      (writing !== row.lemma_key ? match(row)[0] : undefined);
    if (existing) return linkResult(owned, { status: "duplicate", cardId: existing });

    const entries = await searchHistoryDictionary(supabase, writing, row.reading_key);
    if (!entries.length) {
      return batch
        ? { status: "skipped" }
        : {
            status: "manual",
            writing,
            reading: row.reading_key || guessReading(writing, null),
          };
    }
    if (!entryId && entries.length > 1)
      return batch ? { status: "skipped" } : { status: "candidates", entries };
    const entry = entryId ? entries.find((entry) => entry.id === entryId) : entries[0];
    if (!entry) return failure();
    const result = await saveDictionaryCard(
      entry.id,
      { writing, reading: row.reading_key },
      null,
      new FormData(),
    );
    if (result?.status === "manual")
      return {
        status: "manual",
        writing: entry.writing,
        reading: entry.reading,
        entryId: entry.id,
      };
    return linkResult(owned, result);
  } catch {
    return failure();
  }
}

export async function saveHistoryManual(
  id: string,
  form: FormData,
  entryId?: string,
): Promise<HistorySaveResult> {
  try {
    const owned = await readOwnedLookup(id);
    if (!owned) return failure();
    if (entryId) {
      const { supabase, row } = owned;
      const writing = toJapaneseKanji(row.lemma_key);
      const entries = await searchHistoryDictionary(supabase, writing, row.reading_key);
      if (!entries.some((entry) => entry.id === entryId)) return failure();
      form.set("manual", "1");
      return linkResult(
        owned,
        await saveDictionaryCard(
          entryId,
          { writing, reading: row.reading_key },
          null,
          form,
        ),
      );
    }
    return linkResult(owned, await saveManualCard(null, form));
  } catch {
    return failure();
  }
}
