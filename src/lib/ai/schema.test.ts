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
    expect(parsed.suggestedCards).toHaveLength(3);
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

describe("ANALYZE_RESPONSE_JSON_SCHEMA", () => {
  test("is a single object Gemini can constrain, without unions or refs", () => {
    expect(ANALYZE_RESPONSE_JSON_SCHEMA.type).toBe("object");
    expect(ANALYZE_RESPONSE_JSON_SCHEMA.required).toEqual(["result", "suggestedCards"]);
    const encoded = JSON.stringify(ANALYZE_RESPONSE_JSON_SCHEMA);
    expect(encoded).not.toContain('"$ref"');
    expect(encoded).not.toContain('"oneOf"');
    expect(encoded).not.toContain('"anyOf"');
  });
});
