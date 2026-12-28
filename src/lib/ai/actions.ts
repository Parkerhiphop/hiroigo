"use server";

import { revalidatePath } from "next/cache";

import { analysisCards } from "@/lib/ai/analysis-cards";
import { logAnalyzeUsage } from "@/lib/ai/usage";
import { orchestrateAnalyze, orchestrateTranslate } from "@/lib/ai/orchestrate";
import { analyzeMissesUserPrompt } from "@/lib/ai/prompt";
import { resolveAiProvider } from "@/lib/ai/resolve-provider";
import {
  analyzeResponseSchema,
  translateResponseSchema,
  type AnalyzeResponse,
  type TranslateResponse,
} from "@/lib/ai/schema";
import { prepareSuggestion, type PreparedSuggestion } from "@/lib/ai/suggestion";
import {
  toAnalyzeView,
  withLookupCounts,
  type AnalyzeActionState,
  type AnalyzeView,
  type SaveActionState,
  type TranslateActionState,
} from "@/lib/ai/view";
import { looksLikeChinese, MAX_TRANSLATE_INPUT } from "@/lib/analyze/input-mode";
import { loadVisibleCardTags } from "@/lib/cards/queries";
import { normalizeJapaneseInput, toJapaneseKanji } from "@/lib/kanji/japanese";
import { lookupKeysAfterAnalyze, withoutSkippedKeys } from "@/lib/lookup/keys";
import { recordLookupInput } from "@/lib/lookup/history";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { canonicalizeGrammarPattern, normalizeLemma } from "@/lib/cards/dedupe";
import { readCardPatch } from "@/lib/lookup/index-queries";
import { getUserId } from "@/lib/supabase/session";

const MAX_INPUT = 8000;

type AppClient = Awaited<ReturnType<typeof createClient>>;

export async function analyzeInput(
  _previous: AnalyzeActionState,
  formData: FormData,
): Promise<AnalyzeActionState> {
  const original = String(formData.get("input") ?? "").trim();
  const text = normalizeJapaneseInput(original);
  if (!text) return { status: "error", message: "請貼上想解析的日文。" };
  if ([...text].length > MAX_INPUT) {
    return { status: "error", message: "一次最多 8000 個字。" };
  }
  const mode = String(formData.get("mode") ?? "full");
  const chinese = looksLikeChinese(original);
  const misses = stringList(formData.get("misses")).slice(0, 40);
  const spans = chinese ? misses : misses.map(toJapaneseKanji);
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
    userPrompt: mode === "misses" ? analyzeMissesUserPrompt(text, spans) : undefined,
    actor: userId,
    lookupSavedCards: (response) =>
      lookupSavedCards(supabase, analysisCards(response, text)),
    log: (usage) =>
      logAnalyzeUsage(supabase, userId, usage, resolved.provider, "analyze"),
    store: (output) =>
      storeSource(
        supabase,
        userId,
        text,
        "analyze",
        mode === "misses"
          ? { ...output, result: { ...output.result, summaryZh: "" } }
          : output,
      ),
  });
  if (!result.ok) return { status: "error", message: result.message };
  const view = { ...result.view, partial: mode === "misses" };
  if (chinese) return { status: "ok", view };
  const keys = withoutSkippedKeys(
    lookupKeysAfterAnalyze({
      ok: true,
      text,
      words: view.words,
    }),
    skip,
  );
  const counts = await bumpLookupKeys(supabase, keys);
  await recordLookupInput(supabase, userId, text);
  return { status: "ok", view: withLookupCounts(view, counts) };
}

export async function readStoredAnalysis(
  original: string,
): Promise<{ createdAt: string; view: AnalyzeView } | null> {
  if (
    typeof original !== "string" ||
    !original.trim() ||
    [...original.trim()].length > MAX_INPUT
  )
    return null;
  const text = normalizeJapaneseInput(original.trim());
  try {
    const supabase = await createClient();
    const userId = await getUserId(supabase);
    if (!userId) return null;
    const { data: source, error } = await supabase
      .from("source")
      .select("id, created_at, ai_output")
      .eq("user_id", userId)
      .eq("kind", "analyze")
      .eq("raw_input", text)
      .neq("ai_output", "{}")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !source) return null;
    const parsed = analyzeResponseSchema.safeParse(source.ai_output);
    if (!parsed.success) return null;
    const saved = await lookupSavedCards(supabase, analysisCards(parsed.data, text));
    return {
      createdAt: source.created_at,
      view: {
        ...toAnalyzeView(source.id, parsed.data, saved),
        partial: parsed.data.result.summaryZh === "",
      },
    };
  } catch {
    return null;
  }
}

export async function translateToJapanese(
  _previous: TranslateActionState,
  formData: FormData,
): Promise<TranslateActionState> {
  const text = String(formData.get("input") ?? "").trim();
  if (!text) return { status: "error", message: "請輸入想翻譯的中文。" };
  if ([...text].length > MAX_TRANSLATE_INPUT) {
    return { status: "error", message: "一次最多 500 個字。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const resolved = resolveAiProvider();
  if (!resolved.ok) return { status: "error", message: resolved.message };

  const result = await orchestrateTranslate({
    provider: resolved.provider,
    text,
    actor: userId,
    lookupSavedCards: (response) =>
      lookupSavedCards(supabase, response.suggestedCards.map(prepareSuggestion)),
    log: (usage) =>
      logAnalyzeUsage(supabase, userId, usage, resolved.provider, "translate"),
    store: (output) => storeSource(supabase, userId, text, "translate", output),
  });
  return result.ok
    ? { status: "ok", view: result.view }
    : { status: "error", message: result.message };
}

export async function saveSuggestedCards(
  _previous: SaveActionState,
  formData: FormData,
): Promise<SaveActionState> {
  const sourceId = String(formData.get("sourceId") ?? "");
  const rawIndex = formData.get("index");
  const index =
    typeof rawIndex === "string" && /^\d+$/.test(rawIndex) ? Number(rawIndex) : -1;
  if (!sourceId || index < 0) return { status: "error", message: "找不到這張建議卡片。" };

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { data: source, error: sourceError } = await supabase
    .from("source")
    .select("id, kind, raw_input, ai_output")
    .eq("id", sourceId)
    .maybeSingle();
  if (sourceError || !source) return { status: "error", message: "找不到這次解析。" };

  let card: PreparedSuggestion | undefined;
  if (source.kind === "analyze") {
    const parsed = analyzeResponseSchema.safeParse(source.ai_output);
    if (!parsed.success) return { status: "error", message: "這次解析的格式無法再讀。" };
    card = analysisCards(parsed.data, source.raw_input).find(
      (item) => item.index === index && item.type === formData.get("kind"),
    );
    if (card?.type === "vocab" && !card.reading) {
      return { status: "error", message: "這次解析太舊，請重新解析。" };
    }
  } else if (source.kind === "translate") {
    const parsed = translateResponseSchema.safeParse(source.ai_output);
    if (!parsed.success) return { status: "error", message: "這次解析的格式無法再讀。" };
    const suggestion = parsed.data.suggestedCards[index];
    const best =
      parsed.data.interpretations.find(({ best }) => best.ja === suggestion?.translation)
        ?.best ?? parsed.data.interpretations[0].best;
    if (suggestion)
      card = prepareSuggestion(
        { ...suggestion, snippet: source.raw_input, translation: best.ja },
        index,
      );
  } else {
    return { status: "error", message: "這次解析的格式無法再讀。" };
  }

  if (!card) return { status: "error", message: "找不到這張建議卡片。" };

  const { data: deck, error: deckError } = await supabase
    .from("deck")
    .select("id")
    .eq("is_default", true)
    .maybeSingle();
  if (deckError || !deck) {
    return { status: "error", message: "還沒有預設牌組。請重新登入一次。" };
  }

  const outcome = await insertSuggestedCard(supabase, userId, deck.id, sourceId, card);
  if (!outcome) return { status: "error", message: "卡片沒有存成功。" };
  revalidatePath("/");
  revalidatePath("/cards", "layout");
  let tags: string[] | null | undefined;
  if (source.kind === "analyze" && outcome.status === "saved" && card.tags.length) {
    try {
      tags =
        (await loadVisibleCardTags(supabase, [outcome.cardId]))[outcome.cardId] ?? null;
    } catch {
      tags = null;
    }
  }
  return {
    ...outcome,
    ...(tags === undefined ? {} : { tags }),
    patch: await readCardPatch(
      supabase,
      outcome.cardId,
      userId,
      card.type === "grammar"
        ? canonicalizeGrammarPattern(card.pattern)
        : normalizeLemma(card.lemma),
      card.type,
    ),
  };
}

async function lookupSavedCards(
  supabase: AppClient,
  cards: PreparedSuggestion[],
): Promise<ReadonlyMap<string, string>> {
  const keys = [
    ...new Set(
      cards
        .filter((card) => card.type !== "vocab" || card.reading)
        .map((card) => card.dedupeKey),
    ),
  ];
  if (keys.length === 0) return new Map();
  const { data, error } = await supabase
    .from("card")
    .select("id, dedupe_key")
    .in("dedupe_key", keys);
  if (error) return new Map();
  return new Map((data ?? []).map((row) => [row.dedupe_key, row.id]));
}

async function storeSource(
  supabase: AppClient,
  userId: string,
  text: string,
  kind: "analyze" | "translate",
  output: AnalyzeResponse | TranslateResponse,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("source")
    .insert({
      user_id: userId,
      kind,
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
): Promise<{ status: "saved" | "duplicate"; cardId: string } | null> {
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

  if (error?.code === "23505") {
    const { data: existing, error: lookupError } = await supabase
      .from("card")
      .select("id")
      .eq("user_id", userId)
      .eq("dedupe_key", card.dedupeKey)
      .maybeSingle();
    return lookupError || !existing ? null : { status: "duplicate", cardId: existing.id };
  }
  if (error || !data) return null;
  if (!card.snippet) return { status: "saved", cardId: data.id };

  const { error: contextError } = await supabase.from("card_context").insert({
    user_id: userId,
    card_id: data.id,
    source_id: sourceId,
    snippet: card.snippet,
    translation: emptyToNull(card.translation),
    note: emptyToNull(card.contextNote),
  });
  if (contextError) return null;
  return { status: "saved", cardId: data.id };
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
