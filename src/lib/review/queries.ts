import "server-only";

import { isCardType, type CardType } from "@/lib/cards/types";
import { weightForCard, type LookupWeightRow } from "@/lib/lookup/rank";
import { reviewFaces, templateFor } from "@/lib/review/faces";
import { quotePostgrestValue } from "@/lib/cards/search";
import type { JlptLevel } from "@/lib/cards/tags";
import {
  buildFocusQueue,
  buildStudyQueue,
  heldNewCards,
  isDueToday,
  introducedNewCards,
  remainingNewCards,
  type QueueItem,
} from "@/lib/review/queue";
import type {
  RatingCounts,
  ReviewPayload,
  ReviewSummary,
  StudyCard,
} from "@/lib/review/schema";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import {
  formatAppDate,
  formatAppDayLabel,
  startOfNextAppDay,
  studyDayStart,
} from "@/lib/time";
import type { FsrsSnapshot } from "@/lib/fsrs/schedule";

export async function loadReviewOverview(now = new Date()) {
  const supabase = await createClient();
  const [deck, cards, states, logs] = await Promise.all([
    supabase.from("deck").select("new_per_day").eq("is_default", true).maybeSingle(),
    selectAll(supabase.from("card").select("id, type"), [{ column: "id" }]),
    selectAll(supabase.from("review_state").select("card_id, template, state, due"), [
      { column: "id" },
    ]),
    selectAll(
      supabase
        .from("review_log")
        .select("state_before, reviewed_at")
        .eq("state_before", 0)
        .gte("reviewed_at", studyDayStart(now))
        // Quick-sort ratings do not use the daily new-card quota or count as reviews.
        .neq("source", "triage"),
      [{ column: "id" }],
    ),
  ]);
  if (deck.error || cards.error || states.error || logs.error) return null;
  const stateByCard = new Map(
    states.data.map((state) => [`${state.card_id}:${state.template}`, state]),
  );
  let dueCount = 0;
  let available = 0;
  for (const card of cards.data) {
    if (!isCardType(card.type)) continue;
    const state = stateByCard.get(`${card.id}:${templateFor(card.type)}`);
    if (!state) available += 1;
    else if (isDueToday(state, now)) dueCount += 1;
  }
  const introduced = introducedToday(logs.data, now);
  return {
    dueCount,
    newCount: remainingNewCards(available, deck.data?.new_per_day ?? 10, introduced),
  };
}

const EMPTY_COUNTS: RatingCounts = { again: 0, hard: 0, good: 0, easy: 0 };

/** Focused review: only cards with this tag, or at this JLPT level. */
export type ReviewFocus = { tag: string } | { level: JlptLevel };

export async function loadReview(
  now = new Date(),
  focus: ReviewFocus | null = null,
): Promise<ReviewPayload> {
  const supabase = await createClient();
  const dayLabel = formatAppDayLabel(now);
  const empty = emptyPayload(dayLabel);

  const { data: deck, error: deckError } = await supabase
    .from("deck")
    .select("new_per_day")
    .eq("is_default", true)
    .maybeSingle();
  if (deckError) return { ...empty, error: "複習沒有載入成功。" };
  const newPerDay = deck?.new_per_day ?? 10;

  let cardQuery = supabase
    .from("card")
    .select(
      "id, type, lemma, reading, pattern, text, meaning_zh, notes, created_at, source_id, audio_clip_id",
    );
  if (focus && "tag" in focus) {
    cardQuery = cardQuery.filter("tags", "cs", `{${quotePostgrestValue(focus.tag)}}`);
  } else if (focus) {
    cardQuery = cardQuery.eq("jlpt_level", focus.level);
  }
  const { data: cards, error: cardError } = await selectAll(cardQuery, [
    { column: "created_at" },
    { column: "id" },
  ]);
  if (cardError || !cards) return { ...empty, error: "複習沒有載入成功。" };

  const [contexts, states, lookups, logs] = await Promise.all([
    cards.length === 0
      ? { data: [], error: null }
      : selectAll(
          supabase
            .from("card_context")
            .select("card_id, snippet, translation, created_at, audio_clip_id"),
          [{ column: "created_at" }, { column: "id" }],
        ),
    selectAll(
      supabase
        .from("review_state")
        .select(
          "card_id, template, state, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review",
        ),
      [{ column: "id" }],
    ),
    selectAll(
      supabase
        .from("word_lookup")
        .select("card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at"),
      [{ column: "id" }],
    ),
    selectAll(
      supabase
        .from("review_log")
        .select("card_id, rating, state_before, reviewed_at, duration_ms")
        .gte("reviewed_at", studyDayStart(now))
        // Quick-sort ratings do not use the daily new-card quota or count as reviews.
        .neq("source", "triage"),
      [{ column: "id" }],
    ),
  ]);
  if (contexts.error || states.error || lookups.error || logs.error) {
    return { ...empty, error: "複習沒有載入成功。" };
  }

  const contextByCard = new Map<
    string,
    { snippet: string; translation: string | null; audioClipId: string | null }
  >();
  for (const context of contexts.data ?? []) {
    if (!contextByCard.has(context.card_id)) {
      contextByCard.set(context.card_id, {
        snippet: context.snippet,
        translation: context.translation,
        audioClipId: context.audio_clip_id,
      });
    }
  }
  const stateByCard = new Map<string, NonNullable<typeof states.data>[number]>();
  for (const state of states.data ?? [])
    stateByCard.set(`${state.card_id}:${state.template}`, state);
  const weightRows: LookupWeightRow[] = (lookups.data ?? []).map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? "grammar" : "vocab",
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));

  const studyCards: StudyCard[] = [];
  const queueItems: (QueueItem & { card: StudyCard })[] = [];
  for (const row of cards) {
    if (!isCardType(row.type)) continue;
    const context = contextByCard.get(row.id);
    const faces = reviewFaces({
      type: row.type,
      lemma: row.lemma,
      reading: row.reading,
      pattern: row.pattern,
      text: row.text,
      meaningZh: row.meaning_zh,
      notes: row.notes,
      snippet: context?.snippet ?? null,
      translation: context?.translation ?? null,
    });
    const weight = weightForCard(row, weightRows);
    const state = stateByCard.get(`${row.id}:${faces.template}`);
    const fsrs = state ? snapshotFromState(state) : null;
    const card: StudyCard = {
      id: row.id,
      type: row.type,
      template: faces.template,
      lookupCount: weight.lookupCount,
      label: faces.label,
      front: faces.front,
      cloze: faces.cloze,
      headline: faces.headline,
      reading: faces.reading,
      meaning: faces.meaning,
      example: faces.example,
      translation: faces.translation,
      notes: faces.notes,
      source: row.source_id ? `解析 ${formatAppDate(row.created_at)}` : "手動新增",
      spokenFront: faces.spokenFront,
      spokenBack: faces.cloze && row.audio_clip_id ? faces.headline : faces.spokenBack,
      frontAudioClipId: faces.cloze ? null : row.audio_clip_id,
      backAudioClipId:
        row.audio_clip_id ?? (faces.cloze ? (context?.audioClipId ?? null) : null),
      exampleAudioClipId: faces.example ? (context?.audioClipId ?? null) : null,
      fsrs,
    };
    studyCards.push(card);
    queueItems.push({
      id: card.id,
      due: fsrs?.due ?? null,
      state: fsrs?.state ?? null,
      lookupCount: weight.lookupCount,
      lastLookedUpAt: weight.lastLookedUpAt,
      createdAt: row.created_at,
      card,
    });
  }

  const todayLogs = logs.data ?? [];
  const introduced = introducedToday(todayLogs, now);
  const queued = focus
    ? buildFocusQueue({ items: queueItems, now, scope: "due" })
    : buildStudyQueue({
        items: queueItems,
        now,
        newPerDay,
        introducedToday: introduced,
      });
  const held = focus ? [] : heldNewCards(queueItems, queued);
  const dueCards = queued.filter((item) => item.state != null);
  const summary = summarize(todayLogs, states.data ?? [], now);

  return {
    dayLabel,
    dueCount: dueCards.length,
    newCount: queued.length - dueCards.length,
    newPerDay,
    newRemaining: Math.max(0, newPerDay - introduced),
    completedCount: summary.reviewedCount,
    byType: countTypes(dueCards.map((item) => item.card.type)),
    tomorrowDue: summary.tomorrowDue,
    totalCards: studyCards.length,
    queue: queued.map((item) => item.card),
    heldNew: held.map((item) => item.card),
    focus: focus
      ? {
          label: "tag" in focus ? focus.tag : `N${focus.level}`,
          all: buildFocusQueue({ items: queueItems, now, scope: "all" }).map(
            (item) => item.card,
          ),
        }
      : null,
    error: null,
  };
}

export async function loadReviewSummary(now = new Date()): Promise<ReviewSummary | null> {
  const supabase = await createClient();
  const [{ data: logs, error: logError }, { data: states, error: stateError }] =
    await Promise.all([
      selectAll(
        supabase
          .from("review_log")
          .select("rating, duration_ms, reviewed_at")
          .gte("reviewed_at", studyDayStart(now))
          // Quick-sort ratings do not use the daily new-card quota or count as reviews.
          .neq("source", "triage"),
        [{ column: "id" }],
      ),
      selectAll(supabase.from("review_state").select("due"), [{ column: "id" }]),
    ]);
  if (logError || stateError || !logs || !states) return null;
  return summarize(logs, states, now);
}

function introducedToday(
  logs: readonly { state_before: number; reviewed_at: string }[],
  now: Date,
) {
  return introducedNewCards(
    logs.map((log) => ({ stateBefore: log.state_before, reviewedAt: log.reviewed_at })),
    now,
  );
}

function summarize(
  logs: readonly { rating: number; duration_ms: number | null }[],
  states: readonly { due: string }[],
  now: Date,
): ReviewSummary {
  const ratings: RatingCounts = { ...EMPTY_COUNTS };
  let durationMs = 0;
  for (const log of logs) {
    durationMs += log.duration_ms ?? 0;
    if (log.rating === 1) ratings.again += 1;
    else if (log.rating === 2) ratings.hard += 1;
    else if (log.rating === 3) ratings.good += 1;
    else if (log.rating === 4) ratings.easy += 1;
  }
  const reviewedCount = logs.length;
  const goodOrBetter = ratings.good + ratings.easy;
  const tomorrowStart = startOfNextAppDay(now).getTime();
  const dayAfter = startOfNextAppDay(new Date(tomorrowStart)).getTime();
  const tomorrowDue = states.filter((state) => {
    const due = Date.parse(state.due);
    return due >= tomorrowStart && due < dayAfter;
  }).length;
  return {
    reviewedCount,
    durationMs,
    ratings,
    goodOrBetterRatio:
      reviewedCount === 0 ? 0 : Math.round((goodOrBetter / reviewedCount) * 100),
    tomorrowDue,
  };
}

function countTypes(types: CardType[]): ReviewPayload["byType"] {
  const counts = { vocab: 0, grammar: 0, sentence: 0 };
  for (const type of types) counts[type] += 1;
  return counts;
}

function snapshotFromState(state: {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review: string | null;
}): FsrsSnapshot {
  return {
    due: state.due,
    stability: state.stability,
    difficulty: state.difficulty,
    elapsedDays: state.elapsed_days,
    scheduledDays: state.scheduled_days,
    reps: state.reps,
    lapses: state.lapses,
    learningSteps: state.learning_steps,
    state: state.state,
    lastReview: state.last_review,
  };
}

function emptyPayload(dayLabel: string): ReviewPayload {
  return {
    dayLabel,
    dueCount: 0,
    newCount: 0,
    newPerDay: 10,
    newRemaining: 0,
    completedCount: 0,
    byType: { vocab: 0, grammar: 0, sentence: 0 },
    tomorrowDue: 0,
    totalCards: 0,
    queue: [],
    heldNew: [],
    focus: null,
    error: null,
  };
}
