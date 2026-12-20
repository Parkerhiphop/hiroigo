import { expect, test } from "vitest";

import { analysisCards } from "./analysis-cards";
import { fakeAnalyzeOutput } from "./fake";
import { analyzeResponseSchema } from "./schema";

const word = {
  surface: "振り替えて",
  reading: "ふりかえて",
  baseForm: "振り替える",
  baseReading: "ふりかえる",
  partOfSpeech: "動詞",
  meaningZh: "改換",
  inflection: "て形",
};

function response() {
  const output = fakeAnalyzeOutput("明日の便に振り替えて。");
  output.result.words = [word, { ...word, surface: "振り替えた", reading: "ふりかえた" }];
  output.result.grammarPoints = [
    {
      surface: "わけにもいかない",
      pattern: "～わけにもいかない",
      meaningZh: "不能",
      noteZh: "情理",
    },
    {
      surface: "わけにはいきません",
      pattern: "〜わけにはいかない",
      meaningZh: "重複",
      noteZh: "",
    },
  ];
  output.suggestedCards = [
    {
      type: "vocab",
      lemma: "不要",
      reading: "ふよう",
      pattern: "",
      text: "",
      meaningZh: "略",
      notes: "",
      tags: [],
      snippet: "",
      translation: "",
      contextNote: "",
    },
    {
      type: "sentence",
      lemma: "",
      reading: "",
      pattern: "",
      text: "明日の便に振り替えて。",
      meaningZh: "改到明天。",
      notes: "",
      tags: [],
      snippet: "",
      translation: "",
      contextNote: "",
    },
  ];
  return analyzeResponseSchema.parse(output);
}

test("builds the first vocabulary and normalized grammar cards, and only sentence suggestions", () => {
  const cards = analysisCards(response(), "明日の便に振り替えて。");
  expect(cards).toHaveLength(3);
  expect(cards[0]).toMatchObject({
    type: "vocab",
    index: 0,
    lemma: "振り替える",
    reading: "ふりかえる",
    meaningZh: "改換",
    notes: "動詞",
    snippet: "明日の便に振り替えて。",
    translation: "",
  });
  expect(cards[1]).toMatchObject({
    type: "grammar",
    index: 0,
    pattern: "〜わけにはいかない",
    meaningZh: "不能",
    notes: "情理",
  });
  expect(cards[2]).toMatchObject({
    type: "sentence",
    index: 1,
    text: "明日の便に振り替えて。",
  });
});

test("includes the whole input up to 120 characters and omits longer examples", () => {
  for (const length of [120, 121]) {
    const input = "字".repeat(length);
    expect(
      analysisCards(response(), input)
        .slice(0, 2)
        .map((card) => card.snippet),
    ).toEqual(Array(2).fill(length === 120 ? input : ""));
  }
});

test("uses the surface reading only for uninflected legacy words", () => {
  const output = response();
  output.result.words = [
    { ...word, baseReading: "" },
    { ...word, surface: "振り替える", reading: "ふりかえる", baseReading: "" },
  ];
  expect(
    analysisCards(output, "")
      .slice(0, 2)
      .map((card) => card.reading),
  ).toEqual(["", "ふりかえる"]);
});

test("keeps distinct readings and at most two distinct sentence suggestions", () => {
  const output = response();
  output.result.words = [
    {
      ...word,
      surface: "生物",
      baseForm: "生物",
      reading: "せいぶつ",
      baseReading: "せいぶつ",
    },
    {
      ...word,
      surface: "生物",
      baseForm: "生物",
      reading: "なまもの",
      baseReading: "なまもの",
    },
  ];
  const sentence = output.suggestedCards[1];
  output.suggestedCards.push(
    { ...sentence },
    { ...sentence, text: "別の文です。" },
    { ...sentence, text: "三番目の文です。" },
  );
  const cards = analysisCards(output, "");
  expect(
    cards.filter((card) => card.type === "vocab").map((card) => card.reading),
  ).toEqual(["せいぶつ", "なまもの"]);
  expect(
    cards.filter((card) => card.type === "sentence").map((card) => card.index),
  ).toEqual([1, 3]);
});
