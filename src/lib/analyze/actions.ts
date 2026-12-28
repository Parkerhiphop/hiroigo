"use server";

import { z } from "zod";

import {
  lookupKeysForMatches,
  matchSentence,
  type SentenceCard,
  type SentenceMatch,
  type UnmatchedSpan,
} from "@/lib/analyze/match";
import { normalizeLemma, normalizeReading } from "@/lib/cards/dedupe";
import { sameDictionaryEntry, type DictionaryMatch } from "@/lib/dictionary/lookup";
import { dictionaryArray, searchSentenceDictionary } from "@/lib/dictionary/queries";
import { normalizeJapaneseInput, toJapaneseKanji } from "@/lib/kanji/japanese";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import { recordLookupInput } from "@/lib/lookup/history";
import { lookupKeyId, type LookupKind } from "@/lib/lookup/keys";
import { buildLookupWeightIndex, type LookupWeightRow } from "@/lib/lookup/rank";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const morphemeSchema = z.object({
  surface: z.string().min(1).max(80),
  lemma: z.string().max(80),
  reading: z.string().max(80),
  partOfSpeech: z.string().max(80),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

const payloadSchema = z.object({
  text: z.string().trim().min(1).max(8000),
  tokens: z.array(morphemeSchema).min(1).max(400),
  replay: z.boolean().default(false),
});

const dictionarySpansSchema = z
  .array(
    morphemeSchema
      .pick({
        surface: true,
        lemma: true,
        reading: true,
      })
      .extend({
        lemma: z.string().min(1).max(80),
        originalSurface: z.string().min(1).max(80).optional(),
      }),
  )
  .max(400);

export type LocalAnalysis = {
  text: string;
  matches: SentenceMatch[];
  unmatched: (UnmatchedSpan & { originalSurface?: string })[];
  skip: string[];
};

export async function matchLocalSentence(
  payload: unknown,
): Promise<{ ok: true; analysis: LocalAnalysis } | { ok: false; message: string }> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, message: "這段句子沒有辦法比對。" };
  const original = parsed.data.text;
  if ([...original].length > 8000) return { ok: false, message: "一次最多 8000 個字。" };
  const text = normalizeJapaneseInput(original);
  const surfaces = parsed.data.tokens.map((token) => token.surface).join("");
  if (surfaces !== text) return { ok: false, message: "斷詞結果和原文對不上。" };

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const [{ data: cards, error }, { data: lookups, error: lookupError }] =
    await Promise.all([
      selectAll(
        supabase
          .from("card")
          .select("id, type, lemma, reading, pattern, meaning_zh")
          .in("type", ["vocab", "grammar"]),
        [{ column: "id" }],
      ),
      selectAll(
        supabase
          .from("word_lookup")
          .select(
            "card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at",
          ),
        [{ column: "id" }],
      ),
    ]);
  if (error || lookupError || !cards) return { ok: false, message: "卡片沒有載入成功。" };

  const weights: LookupWeightRow[] = (lookups ?? []).map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? "grammar" : "vocab",
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));
  const sentenceCards = toSentenceCards(cards, weights);
  const tokens = parsed.data.tokens;
  let matched = matchSentence(tokens, sentenceCards);
  const savedLemmas = new Set(
    sentenceCards.flatMap((card) =>
      card.type === "vocab" && card.lemma ? [normalizeLemma(card.lemma)] : [],
    ),
  );
  // Without aliases, the matcher already resolves exact and lemma-only matches.
  const differingLemmas = new Set(
    matched.unmatched
      .filter((span) => span.surface === span.lemma && normalizeReading(span.reading))
      .map((span) => normalizeLemma(span.lemma))
      .filter((lemma) => savedLemmas.has(lemma)),
  );
  if (differingLemmas.size) {
    const readings = await Promise.resolve(
      supabase
        .from("dict_entry")
        .select("kanji, kana")
        .overlaps("kanji", dictionaryArray([...differingLemmas])),
    ).catch(() => null);
    if (readings?.data?.length && !readings.error) {
      matched = matchSentence(tokens, sentenceCards, sameDictionaryEntry(readings.data));
    }
  }
  const keys = lookupKeysForMatches(matched.matches, sentenceCards);
  const counts = parsed.data.replay
    ? new Map<string, number>()
    : await bumpLookupKeys(supabase, keys);
  if (!parsed.data.replay) await recordLookupInput(supabase, userId, text);
  const matches = matched.matches.map((match) => {
    const key = keys.find((item) => item.cardId === match.cardId);
    if (!key) return match;
    return { ...match, lookupCount: counts.get(lookupKeyId(key)) ?? match.lookupCount };
  });

  return {
    ok: true,
    analysis: {
      text,
      matches,
      unmatched: matched.unmatched.map((span) => {
        if (text === original) return span;
        const { start, end } = tokens[span.tokenIndex];
        const originalSurface = original.slice(start, end);
        return originalSurface !== span.surface ? { ...span, originalSurface } : span;
      }),
      skip: parsed.data.replay ? [] : keys.map((key) => lookupKeyId(key)),
    },
  };
}

export async function lookupUnmatchedSpans(
  spans: unknown,
): Promise<{ ok: true; hits: (DictionaryMatch | null)[] } | { ok: false }> {
  const parsed = dictionarySpansSchema.safeParse(spans);
  if (!parsed.success) return { ok: false };
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false };
  try {
    const hits = await searchSentenceDictionary(supabase, parsed.data);
    const fallback = parsed.data.flatMap(
      ({ originalSurface, surface, reading }, index) =>
        !hits[index] &&
        originalSurface &&
        originalSurface !== surface &&
        toJapaneseKanji(originalSurface) === surface
          ? [
              {
                index,
                span: { lemma: originalSurface, surface: originalSurface, reading },
              },
            ]
          : [],
    );
    if (fallback.length) {
      const originalHits = await searchSentenceDictionary(
        supabase,
        fallback.map(({ span }) => span),
      );
      fallback.forEach(({ index, span }, position) => {
        const hit = originalHits[position];
        if (hit) hits[index] = { ...hit, query: span.lemma };
      });
    }
    return { ok: true, hits };
  } catch {
    return { ok: false };
  }
}

function toSentenceCards(
  cards: readonly {
    id: string;
    type: string;
    lemma: string | null;
    reading: string | null;
    pattern: string | null;
    meaning_zh: string | null;
  }[],
  weights: readonly LookupWeightRow[],
): SentenceCard[] {
  const weightFor = buildLookupWeightIndex(weights);
  return cards.flatMap((card) => {
    if (card.type !== "vocab" && card.type !== "grammar") return [];
    const kind: LookupKind = card.type;
    return [
      {
        id: card.id,
        type: kind,
        lemma: card.lemma,
        reading: card.reading,
        pattern: card.pattern,
        meaningZh: card.meaning_zh,
        lookupCount: weightFor({
          id: card.id,
          type: kind,
          lemma: card.lemma,
          reading: card.reading,
          pattern: card.pattern,
        }).lookupCount,
      },
    ];
  });
}
