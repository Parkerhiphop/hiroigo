import { describe, expect, test } from "vitest";

import { lookupKeysAfterAnalyze } from "@/lib/lookup/keys";
import {
  cardMatchesLookup,
  isLookupQuery,
  lookupBadgeLabel,
  rankLookupMatches,
  type LookupCard,
} from "@/lib/lookup/rank";

function card(partial: Partial<LookupCard> & Pick<LookupCard, "id">): LookupCard {
  return {
    type: "vocab",
    lemma: null,
    reading: null,
    pattern: null,
    text: null,
    meaningZh: null,
    lookupCount: 0,
    lastLookedUpAt: null,
    ...partial,
  };
}

describe("lookup ranking", () => {
  test("matches lemma, reading, and meaning, including katakana for hiragana", () => {
    const saved = card({
      id: "1",
      lemma: "諦める",
      reading: "あきらめる",
      meaningZh: "放棄",
    });
    expect(cardMatchesLookup(saved, "あきら")).toBe(true);
    expect(cardMatchesLookup(saved, "アキラ")).toBe(true);
    expect(cardMatchesLookup(saved, "諦")).toBe(true);
    expect(cardMatchesLookup(saved, "放棄")).toBe(true);
    expect(cardMatchesLookup(saved, "犬")).toBe(false);
  });

  test("orders matches by count and recency", () => {
    const cards = [
      card({ id: "low", lemma: "明らか", reading: "あきらか", lookupCount: 1 }),
      card({
        id: "older",
        lemma: "諦め",
        reading: "あきらめ",
        lookupCount: 5,
        lastLookedUpAt: "2026-12-01T00:00:00.000Z",
      }),
      card({
        id: "newer",
        lemma: "諦める",
        reading: "あきらめる",
        lookupCount: 5,
        lastLookedUpAt: "2026-12-03T00:00:00.000Z",
      }),
      card({ id: "none", lemma: "秋", reading: "あき", lookupCount: 0 }),
    ];
    expect(rankLookupMatches(cards, "あき").map((item) => item.id)).toEqual([
      "newer",
      "older",
      "low",
      "none",
    ]);
  });

  test("hides the badge at zero and keeps a short single-line query", () => {
    expect(lookupBadgeLabel(0)).toBeNull();
    expect(lookupBadgeLabel(4)).toBe("查 4");
    expect(isLookupQuery("あきら")).toBe(true);
    expect(isLookupQuery("あ".repeat(20))).toBe(true);
    expect(isLookupQuery("あ".repeat(21))).toBe(false);
    expect(isLookupQuery("今日は\n学校")).toBe(false);
    expect(isLookupQuery("  ")).toBe(false);
    expect(isLookupQuery("試験を諦めるわけにはいかない。")).toBe(false);
  });

  test("records content words once and skips a failed analysis", () => {
    const words = [
      { surface: "生物", reading: "せいぶつ", partOfSpeech: "名詞", baseForm: "生物" },
      { surface: "は", reading: "は", partOfSpeech: "助詞", baseForm: "は" },
      { surface: "生物", reading: "せいぶつ", partOfSpeech: "名詞", baseForm: "生物" },
    ];
    expect(
      lookupKeysAfterAnalyze({
        ok: true,
        text: "これはテストのための長い文章で、生物という単語を含んでいます。",
        words,
      }),
    ).toEqual([{ lemmaKey: "生物", readingKey: "せいぶつ" }]);
    expect(
      lookupKeysAfterAnalyze({
        ok: false,
        text: "これはテストのための長い文章で、生物という単語を含んでいます。",
        words,
      }),
    ).toEqual([]);
    expect(
      lookupKeysAfterAnalyze({
        ok: true,
        text: "ぐだぐだ",
        words: [
          {
            surface: "ぐだぐだ",
            reading: "ぐだぐだ",
            partOfSpeech: "副詞",
            baseForm: "ぐだぐだ",
          },
          { surface: "は", reading: "は", partOfSpeech: "助詞", baseForm: "は" },
        ],
      }),
    ).toEqual([{ lemmaKey: "ぐだぐだ", readingKey: "ぐだぐだ" }]);
  });
});

test("uses the dictionary form reading when an AI analysis includes it", () => {
  expect(
    lookupKeysAfterAnalyze({
      ok: true,
      text: "明日の便に振り替えて。",
      words: [
        {
          surface: "振り替えて",
          reading: "ふりかえて",
          baseForm: "振り替える",
          baseReading: "ふりかえる",
          partOfSpeech: "動詞",
        },
      ],
    }),
  ).toEqual([{ lemmaKey: "振り替える", readingKey: "ふりかえる" }]);
});
