"use server";

import { revalidatePath } from "next/cache";

import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import {
  cardEditPatch,
  contextEditPatch,
  hasDuplicateContext,
} from "@/lib/cards/edit-rules";
import { isCardId } from "@/lib/cards/id";
import {
  cardEditFromFormData,
  contextEditFromFormData,
  fieldErrors,
} from "@/lib/cards/schema";
import { rowMatchesCard } from "@/lib/lookup/rank";
import type { Database } from "@/lib/supabase/database.types";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

type Client = Awaited<ReturnType<typeof createClient>>;
type LookupIdentity = Pick<
  Database["public"]["Tables"]["card"]["Row"],
  "id" | "type" | "lemma" | "reading" | "pattern"
>;

export type EditResult =
  | { status: "ok" }
  | { status: "error"; message: string }
  | { status: "invalid"; fieldErrors: Record<string, string> }
  | { status: "duplicate"; cardId: string };

const missingCard = "找不到這張卡片。";
const missingExample = "找不到這句例句。";
const cardFailed = "卡片沒有存成功。內容還在，可以再試一次。";
const exampleFailed = "例句沒有存成功。內容還在，可以再試一次。";

function failure(message: string): EditResult {
  return { status: "error", message };
}

export async function updateCard(
  cardId: string,
  formData: FormData,
): Promise<EditResult> {
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return failure("請先登入。");
  if (!isCardId(cardId)) return failure(missingCard);

  const { data: card, error } = await supabase
    .from("card")
    .select("id, type, lemma, reading, pattern, text, meaning_zh, updated_at")
    .eq("id", cardId)
    .maybeSingle();
  if (error) return failure(cardFailed);
  if (!card) return failure(missingCard);

  const parsed = cardEditFromFormData(formData, card.type, card.meaning_zh);
  if (!parsed.success)
    return { status: "invalid", fieldErrors: fieldErrors(parsed.error) };

  const patch = cardEditPatch(card, parsed.data);
  const key = patch.dedupe_key;
  if (key !== undefined) {
    const { data: conflict, error: lookupError } = await findConflict(
      supabase,
      cardId,
      key,
    );
    if (lookupError) return failure(cardFailed);
    if (conflict) return { status: "duplicate", cardId: conflict.id };
    if (!(await linkOldLookups(supabase, card))) return failure(cardFailed);
  }

  const { data: updated, error: updateError } = await supabase
    .from("card")
    .update(patch)
    .eq("id", cardId)
    .eq("updated_at", card.updated_at)
    .select("id")
    .maybeSingle();
  if (updateError?.code === "23505" && key !== undefined) {
    const { data: conflict } = await findConflict(supabase, cardId, key);
    if (conflict) return { status: "duplicate", cardId: conflict.id };
  }
  if (updateError) return failure(cardFailed);
  if (!updated) return failure("卡片剛剛有變動，請再試一次。");

  revalidatePath("/");
  revalidatePath("/history");
  return revalidateCard(cardId);
}

function findConflict(supabase: Client, cardId: string, key: string) {
  return supabase
    .from("card")
    .select("id")
    .eq("dedupe_key", key)
    .neq("id", cardId)
    .maybeSingle();
}

async function linkOldLookups(supabase: Client, card: LookupIdentity): Promise<boolean> {
  if (card.type === "sentence") return true;
  const key =
    card.type === "grammar"
      ? canonicalizeGrammarPattern(card.pattern ?? "")
      : normalizeLemma(card.lemma ?? "");
  if (!key || [...key].length > 200) return true;

  const { data: lookups, error } = await supabase
    .from("word_lookup")
    .select("id, kind, lemma_key, reading_key")
    .is("card_id", null)
    .eq("kind", card.type)
    .eq("lemma_key", key);
  if (error) return false;
  const matches = lookups.filter((row) =>
    rowMatchesCard(
      {
        kind: card.type === "grammar" ? "grammar" : "vocab",
        lemmaKey: row.lemma_key,
        readingKey: row.reading_key,
      },
      card,
    ),
  );

  let ambiguous = false;
  if (card.type === "vocab" && matches.some((row) => !row.reading_key)) {
    // Raw lemmas can differ while having the same normalized lookup key.
    const others = await selectAll(
      supabase
        .from("card")
        .select("lemma, reading")
        .eq("type", "vocab")
        .neq("id", card.id),
      [{ column: "id" }],
    );
    if (others.error) return false;
    const reading = normalizeReading(card.reading ?? "");
    ambiguous = others.data.some(
      (other) =>
        normalizeLemma(other.lemma ?? "") === key &&
        normalizeReading(other.reading ?? "") !== reading,
    );
  }

  const ids = matches.filter((row) => !ambiguous || row.reading_key).map((row) => row.id);
  if (!ids.length) return true;
  const linked = await supabase
    .from("word_lookup")
    .update({ card_id: card.id })
    .in("id", ids)
    .is("card_id", null);
  return !linked.error;
}

export async function saveExample(
  cardId: string,
  exampleId: string | null,
  formData: FormData,
): Promise<EditResult> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return failure("請先登入。");
  const isEdit = exampleId !== null;
  if (!isCardId(cardId) || (isEdit && !isCardId(exampleId))) {
    return failure(isEdit ? missingExample : missingCard);
  }

  const { data: card, error } = await supabase
    .from("card")
    .select("id")
    .eq("id", cardId)
    .maybeSingle();
  if (error) return failure(exampleFailed);
  if (!card) return failure(isEdit ? missingExample : missingCard);

  const contexts = await selectAll(
    supabase.from("card_context").select("id, snippet").eq("card_id", cardId),
    [{ column: "id" }],
  );
  if (contexts.error) return failure(exampleFailed);
  const existing = contexts.data.find(({ id }) => id === exampleId);
  if (isEdit && !existing) return failure(missingExample);

  const parsed = contextEditFromFormData(formData);
  if (!parsed.success)
    return { status: "invalid", fieldErrors: fieldErrors(parsed.error) };

  const { snippet } = parsed.data;
  if (hasDuplicateContext(contexts.data, snippet, exampleId ?? undefined)) {
    return failure("這句已經在這張卡裡了");
  }

  const patch = contextEditPatch(parsed.data, existing?.snippet);
  const query = existing
    ? supabase
        .from("card_context")
        .update(patch)
        .eq("id", existing.id)
        .eq("card_id", cardId)
        .eq("snippet", existing.snippet)
    : supabase
        .from("card_context")
        .insert({ ...patch, snippet, card_id: cardId, user_id: userId });
  const { data: saved, error: saveError } = await query.select("id").maybeSingle();
  if (saveError) return failure(exampleFailed);
  if (!saved) return failure(existing ? "例句剛剛有變動，請再試一次。" : exampleFailed);
  return revalidateCard(cardId);
}

export async function deleteExample(
  cardId: string,
  exampleId: string,
): Promise<EditResult> {
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return failure("請先登入。");
  if (!isCardId(cardId) || !isCardId(exampleId)) return failure(missingExample);

  const { data: deleted, error } = await supabase
    .from("card_context")
    .delete()
    .eq("id", exampleId)
    .eq("card_id", cardId)
    .select("id")
    .maybeSingle();
  if (error) return failure("例句沒有刪除成功。");
  if (!deleted) return failure(missingExample);
  return revalidateCard(cardId);
}

function revalidateCard(cardId: string): EditResult {
  revalidatePath("/cards", "layout");
  revalidatePath(`/cards/${cardId}`);
  revalidatePath("/review");
  revalidatePath("/review/triage");
  return { status: "ok" };
}
