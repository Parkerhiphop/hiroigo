"use server";

import { revalidatePath } from "next/cache";

import { costForUsage } from "@/lib/ai/gemini";
import { orchestrateAnalyze } from "@/lib/ai/orchestrate";
import type { AiUsage } from "@/lib/ai/provider";
import { analyzeMissesUserPrompt } from "@/lib/ai/prompt";
import { resolveAiProvider } from "@/lib/ai/resolve-provider";
import { analyzeResponseSchema, type AnalyzeResponse } from "@/lib/ai/schema";
import { prepareSuggestion, type PreparedSuggestion } from "@/lib/ai/suggestion";
import {
  withLookupCounts,
  type AnalyzeActionState,
  type SaveActionState,
} from "@/lib/ai/view";
import { lookupKeysAfterAnalyze, withoutSkippedKeys } from "@/lib/lookup/keys";
import { recordLookupInput } from "@/lib/lookup/history";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const MAX_INPUT = 8000;

type AppClient = Awaited<ReturnType<typeof createClient>>;

export async function analyzeInput(
  _previous: AnalyzeActionState,
  formData: FormData,
): Promise<AnalyzeActionState> {
  const text = String(formData.get("input") ?? "").trim();
  if (!text) return { status: "error", message: "請貼上想解析的日文。" };
  if ([...text].length > MAX_INPUT) {
    return { status: "error", message: "一次最多 8000 個字。" };
  }
  const mode = String(formData.get("mode") ?? "full");
  const misses = stringList(formData.get("misses")).slice(0, 40);
  const skip = new Set(stringList(formData.get("skip")));
  if (mode === "misses" && misses.length === 0) {
    return { status: "error", message: "沒有需要交給 AI 的部分。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const resolved = resolveAiProvider();
  if (!resolved.ok) return { status: "error", message: resolved.message };

  const result = await orchestrateAnalyze({
    provider: resolved.provider,
    text,
    userPrompt: mode === "misses" ? analyzeMissesUserPrompt(text, misses) : undefined,
    actor: userId,
    lookupSavedKeys: (response) => lookupSavedKeys(supabase, response),
    log: (usage) =>
      logUsage(supabase, userId, usage, resolved.provider.id, resolved.provider.model),
    store: (output) => storeSource(supabase, userId, text, output),
  });
  if (!result.ok) return { status: "error", message: result.message };
  const keys = withoutSkippedKeys(
    lookupKeysAfterAnalyze({
      ok: true,
      text,
      words: result.view.words,
    }),
    skip,
  );
  const counts = await bumpLookupKeys(supabase, keys);
  await recordLookupInput(supabase, userId, text);
  return { status: "ok", view: withLookupCounts(result.view, counts) };
}

export async function saveSuggestedCards(
  _previous: SaveActionState,
  formData: FormData,
): Promise<SaveActionState> {
  const sourceId = String(formData.get("sourceId") ?? "");
  const indexes = [
    ...new Set(
      formData
        .getAll("index")
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value >= 0),
    ),
  ];
  if (!sourceId || indexes.length === 0) {
    return { status: "error", message: "先勾選要留下的卡片。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { data: source, error: sourceError } = await supabase
    .from("source")
    .select("id, ai_output")
    .eq("id", sourceId)
    .maybeSingle();
  if (sourceError || !source) return { status: "error", message: "找不到這次解析。" };

  const parsed = analyzeResponseSchema.safeParse(source.ai_output);
  if (!parsed.success) return { status: "error", message: "這次解析的格式無法再讀。" };

  const chosen = indexes.flatMap((index) => {
    const card = parsed.data.suggestedCards[index];
    return card ? [prepareSuggestion(card, index)] : [];
  });
  if (chosen.length === 0) return { status: "error", message: "找不到勾選的卡片。" };

  const { data: deck, error: deckError } = await supabase
    .from("deck")
    .select("id")
    .eq("is_default", true)
    .maybeSingle();
  if (deckError || !deck) {
    return { status: "error", message: "還沒有預設牌組。請重新登入一次。" };
  }

  let saved = 0;
  let skipped = 0;
  const handledIndexes: number[] = [];
  for (const card of chosen) {
    const outcome = await insertSuggestedCard(supabase, userId, deck.id, sourceId, card);
    if (outcome === "error") return { status: "error", message: "有些卡片沒有存成功。" };
    handledIndexes.push(card.index);
    if (outcome === "saved") saved += 1;
    else skipped += 1;
  }

  revalidatePath("/cards", "layout");
  return { status: "saved", saved, skipped, handledIndexes };
}

async function lookupSavedKeys(
  supabase: AppClient,
  response: AnalyzeResponse,
): Promise<ReadonlySet<string>> {
  const keys = [
    ...new Set(
      response.suggestedCards.map(
        (card, index) => prepareSuggestion(card, index).dedupeKey,
      ),
    ),
  ];
  if (keys.length === 0) return new Set();
  const { data, error } = await supabase
    .from("card")
    .select("dedupe_key")
    .in("dedupe_key", keys);
  if (error) return new Set();
  return new Set((data ?? []).map((row) => row.dedupe_key));
}

async function logUsage(
  supabase: AppClient,
  userId: string,
  usage: AiUsage | null,
  providerId: string,
  model: string,
): Promise<void> {
  const { error } = await supabase.from("usage_event").insert({
    user_id: userId,
    kind: "analyze",
    provider: usage?.provider ?? providerId,
    model: usage?.model ?? model,
    input_tokens: usage?.inputTokens ?? 0,
    output_tokens: usage?.outputTokens ?? 0,
    est_cost: costForUsage(usage),
  });
  if (error) console.error("Failed to log AI usage:", error.message);
}

async function storeSource(
  supabase: AppClient,
  userId: string,
  text: string,
  output: AnalyzeResponse,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("source")
    .insert({
      user_id: userId,
      kind: "analyze",
      raw_input: text,
      ai_output: output as unknown as Json,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("Failed to store AI source:", error?.message);
    return null;
  }
  return data.id;
}

async function insertSuggestedCard(
  supabase: AppClient,
  userId: string,
  deckId: string,
  sourceId: string,
  card: PreparedSuggestion,
): Promise<"saved" | "skipped" | "error"> {
  const { data, error } = await supabase
    .from("card")
    .insert({
      user_id: userId,
      deck_id: deckId,
      type: card.type,
      dedupe_key: card.dedupeKey,
      lemma: emptyToNull(card.lemma),
      reading: emptyToNull(card.reading),
      pattern: emptyToNull(card.pattern),
      text: emptyToNull(card.text),
      meaning_zh: card.meaningZh,
      notes: emptyToNull(card.notes),
      tags: card.tags,
      dict_entry_id: null,
      source_id: sourceId,
    })
    .select("id")
    .single();

  if (error?.code === "23505") return "skipped";
  if (error || !data) return "error";
  if (!card.snippet) return "saved";

  const { error: contextError } = await supabase.from("card_context").insert({
    user_id: userId,
    card_id: data.id,
    source_id: sourceId,
    snippet: card.snippet,
    translation: emptyToNull(card.translation),
    note: emptyToNull(card.contextNote),
  });
  if (contextError) return "error";
  return "saved";
}

function emptyToNull(value: string): string | null {
  return value ? value : null;
}

function stringList(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && item.length > 0,
    );
  } catch {
    return [];
  }
}
