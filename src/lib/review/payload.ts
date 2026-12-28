import { isCardType, type CardType } from "@/lib/cards/types";
import type { FsrsSnapshot } from "@/lib/fsrs/schedule";
import { buildLookupWeightIndex, type LookupWeightRow } from "@/lib/lookup/rank";
import { reviewFaces } from "@/lib/review/faces";
import {
  buildFocusQueue,
  buildStudyQueue,
  heldNewCards,
  introducedNewCards,
  type QueueItem,
} from "@/lib/review/queue";
import type {
  RatingCounts,
  ReviewPayload,
  ReviewSummary,
  StudyCard,
  StudyExample,
} from "@/lib/review/schema";
import { formatAppDate, formatAppDayLabel, startOfNextAppDay } from "@/lib/time";

export type CardRow = {
  id: string;
  type: CardType;
  lemma: string | null;
  reading: string | null;
  pattern: string | null;
  text: string | null;
  meaning_zh: string | null;
  notes: string | null;
  created_at: string;
  source_id: string | null;
  audio_clip_id: string | null;
};

export type ContextRow = {
  card_id: string;
  snippet: string;
  translation: string | null;
  created_at: string;
  audio_clip_id: string | null;
};

export type StateRow = {
  card_id: string;
  template: string;
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  last_review: string | null;
};

export type LookupRow = {
  card_id: string | null;
  kind: string;
  lemma_key: string;
  reading_key: string;
  lookup_count: number;
  last_looked_up_at: string;
};

export type LogRow = {
  card_id: string;
  rating: number;
  state_before: number;
  reviewed_at: string;
  duration_ms: number | null;
};

/** The review screen shows five held cards at a time; 50 covers ten rounds of "study more". */
const HELD_NEW_LIMIT = 50;

const EMPTY_COUNTS: RatingCounts = { again: 0, hard: 0, good: 0, easy: 0 };

/** Everything `loadReview` computes after the reads. Pure, so it can be tested and timed. */
export function buildReviewPayload(input: {
  now: Date;
  newPerDay: number;
  cards: readonly CardRow[];
  contexts: readonly ContextRow[];
  states: readonly StateRow[];
  lookups: readonly LookupRow[];
  logs: readonly LogRow[];
  /** Focused review on a tag or JLPT level: `cards` holds only that focus. */
  focusLabel?: string | null;
}): ReviewPayload {
  const { now, newPerDay, cards } = input;
  const dayLabel = formatAppDayLabel(now);
  const contextsByCard = new Map<string, StudyExample[]>();
  for (const context of input.contexts) {
    const example = {
      snippet: context.snippet,
      translation: context.translation,
      audioClipId: context.audio_clip_id,
    };
    const examples = contextsByCard.get(context.card_id);
    if (examples) examples.push(example);
    else contextsByCard.set(context.card_id, [example]);
  }
  const stateByCard = new Map<string, StateRow>();
  for (const state of input.states)
    stateByCard.set(`${state.card_id}:${state.template}`, state);
  const weightRows: LookupWeightRow[] = input.lookups.map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? "grammar" : "vocab",
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));

  const weightFor = buildLookupWeightIndex(weightRows);
  const studyCards: StudyCard[] = [];
  const queueItems: (QueueItem & { card: StudyCard })[] = [];
  for (const row of cards) {
    if (!isCardType(row.type)) continue;
    const [context, ...additionalExamples] = contextsByCard.get(row.id) ?? [];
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
    const weight = weightFor(row);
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
      ...(additionalExamples.length ? { additionalExamples } : {}),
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

  const todayLogs = input.logs;
  const introduced = introducedToday(todayLogs, now);
  const focusLabel = input.focusLabel ?? null;
  const queued =
    focusLabel !== null
      ? buildFocusQueue({ items: queueItems, now, scope: "due" })
      : buildStudyQueue({
          items: queueItems,
          now,
          newPerDay,
          introducedToday: introduced,
        });
  const held = focusLabel !== null ? [] : heldNewCards(queueItems, queued);
  const dueCards = queued.filter((item) => item.state != null);
  const summary = summarize(todayLogs, input.states, now);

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
    heldNew: held.slice(0, HELD_NEW_LIMIT).map((item) => item.card),
    focus:
      focusLabel !== null
        ? {
            label: focusLabel,
            all: buildFocusQueue({ items: queueItems, now, scope: "all" }).map(
              (item) => item.card,
            ),
          }
        : null,
    error: null,
  };
}

export function introducedToday(
  logs: readonly { state_before: number; reviewed_at: string }[],
  now: Date,
) {
  return introducedNewCards(
    logs.map((log) => ({ stateBefore: log.state_before, reviewedAt: log.reviewed_at })),
    now,
  );
}

export function summarize(
  logs: readonly { rating: number; duration_ms: number | null }[],
  states: readonly { due: string }[],
  now: Date,
): ReviewSummary {
  const { start, end } = tomorrowRange(now);
  const tomorrowDue = states.filter((state) => {
    const due = Date.parse(state.due);
    return due >= start.getTime() && due < end.getTime();
  }).length;
  return summarizeLogs(logs, tomorrowDue);
}

/** Tomorrow in the app zone: [start, end). */
export function tomorrowRange(now: Date): { start: Date; end: Date } {
  const start = startOfNextAppDay(now);
  return { start, end: startOfNextAppDay(start) };
}

export function summarizeLogs(
  logs: readonly { rating: number; duration_ms: number | null }[],
  tomorrowDue: number,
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

export function emptyPayload(dayLabel: string): ReviewPayload {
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
