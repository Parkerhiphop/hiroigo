import { describe, expect, test } from "vitest";

import { canonicalizeGrammarPattern } from "@/lib/cards/dedupe";
import type { CardType } from "@/lib/cards/types";
import {
  buildLookupWeightIndex,
  weightForCard,
  type LookupWeightRow,
} from "@/lib/lookup/rank";

type WeightCard = {
  id: string;
  type: CardType;
  lemma: string | null;
  reading: string | null;
  pattern?: string | null;
};

const cards: WeightCard[] = [
  { id: "linked", type: "vocab", lemma: "諦める", reading: "あきらめる" },
  { id: "by-key", type: "vocab", lemma: "確か", reading: "たしか" },
  { id: "katakana", type: "vocab", lemma: "パン", reading: "パン" },
  { id: "wildcard", type: "vocab", lemma: "見舞う", reading: "みまう" },
  { id: "other-reading", type: "vocab", lemma: "上手", reading: "うわて" },
  { id: "tie", type: "vocab", lemma: "走る", reading: "はしる" },
  {
    id: "grammar",
    type: "grammar",
    lemma: null,
    reading: null,
    pattern: "〜わけにもいかない",
  },
  {
    id: "grammar-no-pattern",
    type: "grammar",
    lemma: null,
    reading: null,
    pattern: null,
  },
  { id: "sentence", type: "sentence", lemma: null, reading: null },
  { id: "no-lemma", type: "vocab", lemma: null, reading: "なし" },
  { id: "unseen", type: "vocab", lemma: "未知", reading: "みち" },
];

const rows: LookupWeightRow[] = [
  // A linked row wins even when a key row has a higher count.
  {
    cardId: "linked",
    lemmaKey: "諦める",
    readingKey: "あきらめる",
    lookupCount: 2,
    lastLookedUpAt: "2026-12-01T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "諦める",
    readingKey: "あきらめる",
    lookupCount: 9,
    lastLookedUpAt: "2026-12-02T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "確か",
    readingKey: "たしか",
    lookupCount: 3,
    lastLookedUpAt: "2026-12-03T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "確か",
    readingKey: "たしか",
    lookupCount: 5,
    lastLookedUpAt: "2026-11-03T00:00:00Z",
  },
  // Rows linked to another card still match by key.
  {
    cardId: "elsewhere",
    lemmaKey: "パン",
    readingKey: "ぱん",
    lookupCount: 4,
    lastLookedUpAt: "2026-12-04T00:00:00Z",
  },
  // A blank reading key matches any reading.
  {
    cardId: null,
    lemmaKey: "見舞う",
    readingKey: "",
    lookupCount: 1,
    lastLookedUpAt: "2026-12-05T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "上手",
    readingKey: "じょうず",
    lookupCount: 7,
    lastLookedUpAt: "2026-12-06T00:00:00Z",
  },
  // Same count: the later lookup wins; full ties keep the first row.
  {
    cardId: null,
    lemmaKey: "走る",
    readingKey: "はしる",
    lookupCount: 2,
    lastLookedUpAt: "2026-12-07T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "走る",
    readingKey: "はしる",
    lookupCount: 2,
    lastLookedUpAt: "2026-12-08T00:00:00Z",
  },
  {
    cardId: null,
    lemmaKey: "走る",
    readingKey: "",
    lookupCount: 2,
    lastLookedUpAt: "2026-12-08T00:00:00Z",
  },
  {
    cardId: null,
    kind: "grammar",
    lemmaKey: canonicalizeGrammarPattern("〜わけにはいかない"),
    readingKey: "",
    lookupCount: 6,
    lastLookedUpAt: "2026-12-09T00:00:00Z",
  },
  // A grammar row with a reading key, and a vocab row with a grammar key, never match grammar.
  {
    cardId: null,
    kind: "grammar",
    lemmaKey: canonicalizeGrammarPattern("〜わけにはいかない"),
    readingKey: "x",
    lookupCount: 8,
    lastLookedUpAt: "2026-12-10T00:00:00Z",
  },
  {
    cardId: null,
    kind: "vocab",
    lemmaKey: canonicalizeGrammarPattern("〜わけにはいかない"),
    readingKey: "",
    lookupCount: 8,
    lastLookedUpAt: "2026-12-10T00:00:00Z",
  },
  {
    cardId: "sentence",
    lemmaKey: "文",
    readingKey: "",
    lookupCount: 1,
    lastLookedUpAt: "2026-12-11T00:00:00Z",
  },
];

describe("buildLookupWeightIndex", () => {
  test("returns the same weight as weightForCard for every card", () => {
    const weightFor = buildLookupWeightIndex(rows);
    for (const card of cards) {
      expect(weightFor(card), card.id).toEqual(weightForCard(card, rows));
    }
  });

  test("covers the cases the fixture is meant to exercise", () => {
    const weightFor = buildLookupWeightIndex(rows);
    expect(weightFor(cards[0]).lookupCount).toBe(2);
    expect(weightFor(cards[1]).lookupCount).toBe(5);
    expect(weightFor(cards[2]).lookupCount).toBe(4);
    expect(weightFor(cards[3]).lookupCount).toBe(1);
    expect(weightFor(cards[4]).lookupCount).toBe(0);
    expect(weightFor(cards[5]).lastLookedUpAt).toBe("2026-12-08T00:00:00Z");
    expect(weightFor(cards[6]).lookupCount).toBe(6);
    expect(weightFor(cards[8]).lookupCount).toBe(1);
    expect(weightFor(cards[10])).toEqual({ lookupCount: 0, lastLookedUpAt: null });
  });

  test("weights 10,000 cards against 500 lookup rows quickly", () => {
    const many = Array.from({ length: 10_000 }, (_, i) => ({
      id: `c${i}`,
      type: "vocab" as const,
      lemma: `語${i}`,
      reading: `ご${i}`,
    }));
    const lookups: LookupWeightRow[] = Array.from({ length: 500 }, (_, i) => ({
      cardId: i % 2 ? `c${i * 20}` : null,
      lemmaKey: `語${i * 20}`,
      readingKey: `ご${i * 20}`,
      lookupCount: (i % 5) + 1,
      lastLookedUpAt: "2026-12-01T00:00:00Z",
    }));
    const started = performance.now();
    const weightFor = buildLookupWeightIndex(lookups);
    const weights = many.map((card) => weightFor(card));
    expect(performance.now() - started).toBeLessThan(100);
    expect(weights.filter((weight) => weight.lookupCount > 0)).toHaveLength(500);
  });
});
