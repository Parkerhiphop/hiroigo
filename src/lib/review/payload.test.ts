import { describe, expect, test } from "vitest";

import {
  buildReviewPayload,
  summarize,
  summarizeLogs,
  tomorrowRange,
  type CardRow,
  type ContextRow,
  type LogRow,
  type LookupRow,
  type StateRow,
} from "@/lib/review/payload";

const now = new Date("2026-12-14T03:00:00Z"); // 12:00 in Tokyo
const hour = 3_600_000;
const day = 24 * hour;
const iso = (offset: number) => new Date(now.getTime() + offset).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function card(n: number, partial: Partial<CardRow> = {}): CardRow {
  return {
    id: id(n),
    type: "vocab",
    lemma: `語${n}`,
    reading: `ご${n}`,
    pattern: null,
    text: null,
    meaning_zh: `意思${n}`,
    notes: null,
    created_at: iso(-(100 - n) * day),
    source_id: n % 3 === 0 ? id(900) : null,
    audio_clip_id: n % 4 === 0 ? id(800 + n) : null,
    ...partial,
  };
}

function state(n: number, partial: Partial<StateRow> = {}): StateRow {
  return {
    card_id: id(n),
    template: "recognition",
    state: 2,
    due: iso(-hour),
    stability: 5,
    difficulty: 5,
    elapsed_days: 3,
    scheduled_days: 3,
    reps: 3,
    lapses: 0,
    learning_steps: 0,
    last_review: iso(-3 * day),
    ...partial,
  };
}

const cards: CardRow[] = [
  ...Array.from({ length: 30 }, (_, i) => card(i + 1)),
  card(31, {
    type: "grammar",
    lemma: null,
    reading: null,
    pattern: "〜わけにはいかない",
  }),
  card(32, { type: "grammar", lemma: null, reading: null, pattern: "〜ざるを得ない" }),
  card(33, {
    type: "sentence",
    lemma: null,
    reading: null,
    text: "夢を諦めるわけにはいかない。",
  }),
  card(34, { type: "sentence", lemma: null, reading: null, text: "雨が降りそうだ。" }),
];

const states: StateRow[] = [
  state(1),
  state(2, { due: iso(-2 * day) }),
  state(3, { due: iso(10 * hour) }), // later today in Tokyo
  state(4, { due: iso(day) }), // tomorrow
  state(5, { due: iso(day + hour) }), // tomorrow
  state(6, { due: iso(5 * day) }),
  state(7, { state: 1, due: iso(-60_000) }), // learning, due now
  state(8, { state: 1, due: iso(10 * 60_000) }), // learning, not yet
  state(9, { state: 3, due: iso(-60_000) }), // relearning, due now
  state(31, { template: "cloze", due: iso(-hour) }),
  state(33, { template: "cloze", due: iso(-hour) }),
];

const contexts: ContextRow[] = [
  {
    card_id: id(1),
    snippet: "例文一",
    translation: "例句一",
    created_at: iso(-50 * day),
    audio_clip_id: id(701),
  },
  {
    card_id: id(1),
    snippet: "例文二",
    translation: null,
    created_at: iso(-40 * day),
    audio_clip_id: null,
  },
  {
    card_id: id(31),
    snippet: "夢を諦めるわけにはいかない。",
    translation: "不能放棄夢想。",
    created_at: iso(-30 * day),
    audio_clip_id: id(702),
  },
];

const lookups: LookupRow[] = [
  {
    card_id: id(2),
    kind: "vocab",
    lemma_key: "語2",
    reading_key: "ご2",
    lookup_count: 4,
    last_looked_up_at: iso(-day),
  },
  {
    card_id: null,
    kind: "vocab",
    lemma_key: "語1",
    reading_key: "",
    lookup_count: 2,
    last_looked_up_at: iso(-2 * day),
  },
  {
    card_id: null,
    kind: "vocab",
    lemma_key: "語15",
    reading_key: "ご15",
    lookup_count: 6,
    last_looked_up_at: iso(-3 * day),
  },
];

const logs: LogRow[] = [
  {
    card_id: id(10),
    rating: 3,
    state_before: 0,
    reviewed_at: iso(-2 * hour),
    duration_ms: 4000,
  },
  {
    card_id: id(11),
    rating: 1,
    state_before: 0,
    reviewed_at: iso(-hour),
    duration_ms: 6000,
  },
  {
    card_id: id(1),
    rating: 4,
    state_before: 2,
    reviewed_at: iso(-30 * 60_000),
    duration_ms: null,
  },
];

describe("buildReviewPayload", () => {
  test("keeps the queue, counts, and cards of the original loadReview", () => {
    const payload = buildReviewPayload({
      now,
      newPerDay: 10,
      cards,
      contexts,
      states,
      lookups,
      logs,
    });
    expect(payload).toMatchSnapshot();
  });

  test("includes later examples on the back while keeping the primary example", () => {
    const payload = buildReviewPayload({
      now,
      newPerDay: 10,
      cards,
      contexts,
      states,
      lookups,
      logs,
    });

    expect(payload.queue.find((card) => card.id === id(1))).toMatchObject({
      example: "例文一",
      exampleAudioClipId: id(701),
      additionalExamples: [{ snippet: "例文二", translation: null, audioClipId: null }],
    });
  });

  test("sends at most 50 held new cards but counts every card", () => {
    const many = Array.from({ length: 200 }, (_, i) => card(i + 1));
    const payload = buildReviewPayload({
      now,
      newPerDay: 10,
      cards: many,
      contexts: [],
      states: [],
      lookups: [],
      logs: [],
    });
    expect(payload.totalCards).toBe(200);
    expect(payload.newCount).toBe(10);
    expect(payload.heldNew).toHaveLength(50);
    // The held cards are the oldest new cards after the queued ones.
    expect(payload.heldNew[0].id).toBe(id(11));
  });

  test("builds a 10,000-card payload with 500 lookups quickly", () => {
    const many = Array.from({ length: 10_000 }, (_, i) => card(i + 1));
    const manyStates = Array.from({ length: 2000 }, (_, i) =>
      state(i + 1, { due: iso(i < 60 ? -hour : ((i % 60) + 1) * day) }),
    );
    const manyLookups: LookupRow[] = Array.from({ length: 500 }, (_, i) => ({
      card_id: i % 2 ? id(i * 20 + 1) : null,
      kind: "vocab",
      lemma_key: `語${i * 20 + 1}`,
      reading_key: `ご${i * 20 + 1}`,
      lookup_count: (i % 5) + 1,
      last_looked_up_at: iso(-day),
    }));
    const started = performance.now();
    const payload = buildReviewPayload({
      now,
      newPerDay: 10,
      cards: many,
      contexts: [],
      states: manyStates,
      lookups: manyLookups,
      logs: [],
    });
    expect(performance.now() - started).toBeLessThan(300);
    expect(payload.dueCount).toBe(60);
  });

  test("summarizes today's ratings the same way with a counted tomorrow", () => {
    const fromStates = summarize(logs, states, now);
    expect(fromStates).toEqual({
      reviewedCount: 3,
      durationMs: 10000,
      ratings: { again: 1, hard: 0, good: 1, easy: 1 },
      goodOrBetterRatio: 67,
      tomorrowDue: 2,
    });
    expect(summarizeLogs(logs, 2)).toEqual(fromStates);
    const { start, end } = tomorrowRange(now);
    expect(start.toISOString()).toBe("2026-12-14T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-15T15:00:00.000Z");
  });
});
