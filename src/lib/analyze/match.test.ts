import { describe, expect, test } from "vitest";

import {
  grammarLiteral,
  lookupKeysForMatches,
  matchSentence,
  type SentenceCard,
} from "@/lib/analyze/match";
import type { Morpheme } from "@/lib/tokenize/types";

function token(
  surface: string,
  lemma: string,
  partOfSpeech: string,
  reading = "",
): Morpheme {
  return { surface, lemma, reading, partOfSpeech, start: 0, end: surface.length };
}

const acceptance = [
  token("試験", "試験", "名詞,サ変接続", "シケン"),
  token("を", "を", "助詞,格助詞", "ヲ"),
  token("諦める", "諦める", "動詞,自立", "アキラメル"),
  token("わけ", "わけ", "名詞,非自立", "ワケ"),
  token("に", "に", "助詞,格助詞", "ニ"),
  token("は", "は", "助詞,係助詞", "ハ"),
  token("いか", "いく", "動詞,自立", "イカ"),
  token("ない", "ない", "助動詞", "ナイ"),
  token("。", "。", "記号,句点"),
];

const partial = [
  ...acceptance,
  token("ぐだぐだしてる", "ぐだぐだしてる", "名詞,一般"),
  token("場合", "場合", "名詞,副詞可能", "バアイ"),
  token("じゃ", "じゃ", "助詞,副助詞", "ジャ"),
  token("ない", "ない", "助動詞", "ナイ"),
  token("。", "。", "記号,句点"),
];

function cards(): SentenceCard[] {
  return [
    {
      id: "exam",
      type: "vocab",
      lemma: "試験",
      reading: "しけん",
      pattern: null,
      meaningZh: "考試",
      lookupCount: 8,
    },
    {
      id: "give-up",
      type: "vocab",
      lemma: "諦める",
      reading: "あきらめる",
      pattern: null,
      meaningZh: "放棄",
      lookupCount: 12,
    },
    {
      id: "wake",
      type: "grammar",
      lemma: null,
      reading: null,
      pattern: "〜わけにはいかない",
      meaningZh: "不能…",
      lookupCount: 3,
    },
  ];
}

describe("sentence matching", () => {
  test("matches lemmas and a multi-token grammar pattern, and skips function words", () => {
    const result = matchSentence(acceptance, cards());
    expect(result.unmatched).toEqual([]);
    expect(result.matches.map((match) => match.headline)).toEqual([
      "試験",
      "諦める",
      "〜わけにはいかない",
    ]);
    expect(result.matches.map((match) => match.kind)).toEqual([
      "vocab",
      "vocab",
      "grammar",
    ]);
    const keys = lookupKeysForMatches(result.matches, cards());
    expect(keys).toEqual([
      { kind: "vocab", lemmaKey: "試験", readingKey: "しけん", cardId: "exam" },
      { kind: "vocab", lemmaKey: "諦める", readingKey: "あきらめる", cardId: "give-up" },
      {
        kind: "grammar",
        lemmaKey: "〜わけにはいかない",
        readingKey: "",
        cardId: "wake",
      },
    ]);
  });

  test("folds 〜わけにもいかない and わけにはいきません onto the same grammar card", () => {
    expect(grammarLiteral("〜わけにもいかない")).toBe("わけにはいかない");
    expect(grammarLiteral("わけにはいきません")).toBe("わけにはいかない");
    const cousin = [
      token("断る", "断る", "動詞,自立"),
      token("わけ", "わけ", "名詞,非自立"),
      token("に", "に", "助詞,格助詞"),
      token("も", "も", "助詞,係助詞"),
      token("いか", "いく", "動詞,自立"),
      token("ない", "ない", "助動詞"),
    ];
    const polite = [
      token("わけ", "わけ", "名詞,一般"),
      token("に", "に", "助詞,格助詞"),
      token("は", "は", "助詞,係助詞"),
      token("いき", "いく", "動詞,自立"),
      token("ませ", "ます", "助動詞"),
      token("ん", "ん", "助動詞"),
    ];
    const storedAsCousin: SentenceCard[] = [
      {
        id: "wake",
        type: "grammar",
        lemma: null,
        reading: null,
        pattern: "〜わけにもいかない",
        meaningZh: "不能…",
        lookupCount: 0,
      },
    ];
    expect(matchSentence(cousin, cards()).matches.map((match) => match.cardId)).toEqual([
      "wake",
    ]);
    expect(
      matchSentence(polite, storedAsCousin).matches.map((match) => match.headline),
    ).toEqual(["〜わけにもいかない"]);
  });

  test("lists unmatched content words without including particles or covered grammar", () => {
    const result = matchSentence(partial, [
      ...cards(),
      {
        id: "exam-other-reading",
        type: "vocab",
        lemma: "試験",
        reading: "べつのよみ",
        pattern: null,
        meaningZh: "另一個讀音",
        lookupCount: 1,
      },
      {
        id: "same-reading",
        type: "vocab",
        lemma: "テスト",
        reading: "しけん",
        pattern: null,
        meaningZh: "不該對到",
        lookupCount: 99,
      },
    ]);
    expect(result.matches.map((match) => match.cardId)).toEqual([
      "exam",
      "give-up",
      "wake",
    ]);
    expect(result.unmatched.map((span) => span.surface)).toEqual([
      "ぐだぐだしてる",
      "場合",
    ]);
    expect(result.unmatched.map((span) => span.lemma)).not.toContain("を");
    expect(result.unmatched.map((span) => span.lemma)).not.toContain("いく");
  });

  test("prefers equal readings after normalization, then breaks ties by count and id", () => {
    const base = { ...cards()[0], lemma: "便" };
    const candidates = [
      { ...base, id: "other-reading", reading: "べん", lookupCount: 99 },
      { ...base, id: "missing-reading", reading: null, lookupCount: 98 },
      { ...base, id: "lower-count", reading: "びん", lookupCount: 1 },
      { ...base, id: "bin-b", reading: "びん", lookupCount: 2 },
      { ...base, id: "bin-a", reading: "びん", lookupCount: 2 },
    ];
    const result = matchSentence([token("便", "便", "名詞", "ﾋﾞﾝ")], candidates);
    expect(result.matches.map(({ cardId }) => cardId)).toEqual(["bin-a"]);

    const loanword = { ...base, lemma: "スープ", reading: "すーぷ" };
    expect(
      matchSentence([token("スープ", "スープ", "名詞", "スープ")], [loanword]).matches,
    ).toHaveLength(1);
  });

  test.each([
    { surface: "振り替える", reading: "", cardReading: "ふりかえる" },
    { surface: "振り替える", reading: "フリカエル", cardReading: null },
    { surface: "振り替え", reading: "フリカエ", cardReading: "ふりかえる" },
  ])("falls back to the lemma for $surface / $reading / $cardReading", (sample) => {
    const saved = { ...cards()[0], lemma: "振り替える", reading: sample.cardReading };
    const sameEntry = () => {
      throw new Error("Lemma-only matches do not need JMdict");
    };
    const result = matchSentence(
      [token(sample.surface, "振り替える", "動詞", sample.reading)],
      [saved],
      sameEntry,
    );
    expect(result.matches.map(({ cardId }) => cardId)).toEqual([saved.id]);
  });

  test("accepts different readings of a single dictionary entry", () => {
    const saved = { ...cards()[0], lemma: "明日", reading: "あす" };
    const result = matchSentence(
      [token("明日", "明日", "名詞", "アシタ")],
      [saved],
      (lemma, tokenReading, cardReading) =>
        lemma === "明日" && tokenReading === "あした" && cardReading === "あす",
    );
    expect(result.matches.map(({ cardId }) => cardId)).toEqual([saved.id]);
  });

  test("does not prefer a coincidental reading match for an inflected token", () => {
    const base = { ...cards()[0], lemma: "振り替える" };
    const result = matchSentence(
      [token("振り替え", "振り替える", "動詞", "フリカエ")],
      [
        { ...base, id: "base-reading", reading: "ふりかえる", lookupCount: 8 },
        { ...base, id: "surface-reading", reading: "ふりかえ", lookupCount: 1 },
      ],
    );
    expect(result.matches.map(({ cardId }) => cardId)).toEqual(["base-reading"]);
  });

  test("leaves different words unmatched and produces no lookup key", () => {
    const saved = { ...cards()[0], lemma: "便", reading: "べん" };
    const result = matchSentence([token("便", "便", "名詞", "ビン")], [saved]);
    expect(result.matches).toEqual([]);
    expect(result.unmatched).toEqual([
      {
        lemma: "便",
        surface: "便",
        reading: "ビン",
        partOfSpeech: "名詞",
        tokenIndex: 0,
      },
    ]);
    expect(lookupKeysForMatches(result.matches, [saved])).toEqual([]);
  });

  test("counts one repeated lemma once", () => {
    const repeated = [
      token("試験", "試験", "名詞,一般"),
      token("と", "と", "助詞,並立助詞"),
      token("試験", "試験", "名詞,一般"),
    ];
    const result = matchSentence(repeated, cards());
    expect(result.matches).toHaveLength(1);
    expect(lookupKeysForMatches(result.matches, cards())).toHaveLength(1);
    expect(result.unmatched).toEqual([]);
  });
});
