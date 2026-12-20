import { describe, expect, test } from "vitest";

import { fakeAnalyzeOutput } from "@/lib/ai/fake";
import {
  ANALYZE_RESPONSE_JSON_SCHEMA,
  aiEnvelopeSchema,
  analyzeResponseSchema,
  analyzeResultSchema,
} from "@/lib/ai/schema";

const emptyCard = {
  lemma: "",
  reading: "",
  pattern: "",
  text: "",
  notes: "",
  tags: [] as string[],
  snippet: "",
  translation: "",
  contextNote: "",
};

describe("analyzeResponseSchema", () => {
  test("accepts the shared envelope from the fake provider", () => {
    const parsed = analyzeResponseSchema.parse(fakeAnalyzeOutput("生物"));
    expect(parsed.result.summaryZh).toContain("解析完成");
    expect(parsed.suggestedCards).toHaveLength(0);
  });

  test("keeps the first items when a response exceeds the array caps", () => {
    const payload = fakeAnalyzeOutput("昨日、映画を見ましたでした。");
    const { result, suggestedCards } = payload;
    result.words = Array.from({ length: 41 }, (_, index) => ({
      ...result.words[0],
      surface: `単語${index + 1}`,
    }));
    result.grammarPoints = Array.from({ length: 13 }, () => result.grammarPoints[0]);
    result.corrections = Array.from({ length: 9 }, () => result.corrections[0]);
    const tags = Array.from({ length: 9 }, (_, index) => `タグ${index + 1}`);
    payload.suggestedCards = Array.from({ length: 9 }, () => ({
      ...suggestedCards[0],
      tags,
    }));

    const parsed = analyzeResponseSchema.parse(payload);
    expect(parsed.result.words).toEqual(result.words.slice(0, 40));
    expect(parsed.result.grammarPoints).toHaveLength(12);
    expect(parsed.result.corrections).toHaveLength(8);
    expect(parsed.suggestedCards).toHaveLength(8);
    expect(parsed.suggestedCards[0].tags).toEqual(tags.slice(0, 8));
  });

  test("rejects a vocab card without a reading", () => {
    const parsed = analyzeResponseSchema.safeParse({
      ...fakeAnalyzeOutput("生物"),
      suggestedCards: [
        {
          ...emptyCard,
          type: "vocab",
          lemma: "生物",
          meaningZh: "生物",
        },
      ],
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.includes("reading"))).toBe(
        true,
      );
    }
  });

  test("rejects a grammar card without a pattern", () => {
    const parsed = analyzeResponseSchema.safeParse({
      ...fakeAnalyzeOutput("x"),
      suggestedCards: [{ ...emptyCard, type: "grammar", meaningZh: "不能" }],
    });
    expect(parsed.success).toBe(false);
  });

  test("wraps any feature result in the same envelope", () => {
    const schema = aiEnvelopeSchema(analyzeResultSchema);
    expect(schema.safeParse(fakeAnalyzeOutput("生物")).success).toBe(true);
  });
});

test("defaults missing dictionary-form reading in old analysis data", () => {
  const output = fakeAnalyzeOutput("生物");
  const { baseReading, ...legacy } = {
    ...output.result.words[0],
    baseReading: "せいぶつ",
  };
  expect(baseReading).toBe("せいぶつ");
  expect(
    analyzeResponseSchema.parse({
      ...output,
      result: { ...output.result, words: [legacy] },
    }).result.words[0].baseReading,
  ).toBe("");
});

describe("ANALYZE_RESPONSE_JSON_SCHEMA", () => {
  test("requires baseReading in Gemini word items", () => {
    const word = ANALYZE_RESPONSE_JSON_SCHEMA.properties.result.properties.words.items;
    expect(word.properties).toHaveProperty("baseReading", { type: "string" });
    expect(word.required).toContain("baseReading");
  });
  test("omits array and numeric bounds", () => {
    expect(JSON.stringify(ANALYZE_RESPONSE_JSON_SCHEMA)).not.toMatch(
      /"(?:maxItems|minItems|minimum|maximum)"/,
    );
  });

  test("is a single object Gemini can constrain, without unions or refs", () => {
    expect(ANALYZE_RESPONSE_JSON_SCHEMA.type).toBe("object");
    expect(ANALYZE_RESPONSE_JSON_SCHEMA.required).toEqual(["result", "suggestedCards"]);
    const encoded = JSON.stringify(ANALYZE_RESPONSE_JSON_SCHEMA);
    expect(encoded).not.toContain('"$ref"');
    expect(encoded).not.toContain('"oneOf"');
    expect(encoded).not.toContain('"anyOf"');
  });
});

test("defaults missing translation in legacy output and requires it in Gemini", () => {
  const output = fakeAnalyzeOutput("明日の便に振り替えて。");
  expect(
    analyzeResponseSchema.parse({
      ...output,
      result: { ...output.result, translationZh: undefined },
    }).result,
  ).toHaveProperty("translationZh", "");
  expect(ANALYZE_RESPONSE_JSON_SCHEMA.properties.result.properties).toHaveProperty(
    "translationZh",
    { type: "string" },
  );
  expect(ANALYZE_RESPONSE_JSON_SCHEMA.properties.result.required).toContain(
    "translationZh",
  );
});

test("fake AI translates sentences but not word lists", () => {
  expect(fakeAnalyzeOutput("明日の便に振り替えて。").result.translationZh).toBeTruthy();
  expect(
    fakeAnalyzeOutput("明日、便、試験、台風、飛行機、欠航、場合、振り替える").result
      .translationZh,
  ).toBe("");
});
