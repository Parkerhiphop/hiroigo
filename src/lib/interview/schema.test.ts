import { describe, expect, test } from "vitest";

import { fakeInterviewRewrite } from "@/lib/interview/fake-rewrite";
import {
  INTERVIEW_REWRITE_JSON_SCHEMA,
  interviewRewriteResponseSchema,
} from "@/lib/interview/schema";
import { estimateReadSeconds } from "@/lib/interview/read-time";

describe("interviewRewriteResponseSchema", () => {
  test("accepts the shared envelope from the fake rewrite", () => {
    const parsed = interviewRewriteResponseSchema.parse(
      fakeInterviewRewrite("請自我介紹", 60),
    );
    expect(parsed.result.faithfulJa).toContain("はじめまして");
    expect(parsed.result.scriptJa.length).toBeGreaterThan(0);
    expect(parsed.suggestedCards).toEqual([]);
  });

  test("keeps the first eight changes when the rewrite exceeds the cap", () => {
    const payload = fakeInterviewRewrite("請自我介紹", 60);
    payload.result.changes = Array.from({ length: 9 }, (_, index) => ({
      ...payload.result.changes[0],
      summaryZh: `修改${index + 1}`,
    }));

    const parsed = interviewRewriteResponseSchema.parse(payload);
    expect(parsed.result.changes).toEqual(payload.result.changes.slice(0, 8));
  });

  test.each([
    [-1, 0],
    [900, 600],
  ])("clamps estimatedSeconds from %i to %i", (seconds, expected) => {
    const payload = fakeInterviewRewrite("請自我介紹", 60);
    payload.result.estimatedSeconds = seconds;

    const parsed = interviewRewriteResponseSchema.parse(payload);
    expect(parsed.result.estimatedSeconds).toBe(expected);
  });

  test("rejects a rewrite that has no spoken script", () => {
    const payload = fakeInterviewRewrite("自己紹介です。", 45);
    payload.result.scriptJa = "   ";
    expect(interviewRewriteResponseSchema.safeParse(payload).success).toBe(false);
  });

  test("keeps an empty faithful translation when the draft is Japanese", () => {
    const parsed = interviewRewriteResponseSchema.parse(
      fakeInterviewRewrite("自己紹介です。", 45),
    );
    expect(parsed.result.inputLanguage).toBe("ja");
    expect(parsed.result.faithfulJa).toBe("");
    expect(parsed.result.estimatedSeconds).toBe(45);
  });
});

describe("INTERVIEW_REWRITE_JSON_SCHEMA", () => {
  test("omits array and numeric bounds", () => {
    expect(JSON.stringify(INTERVIEW_REWRITE_JSON_SCHEMA)).not.toMatch(
      /"(?:maxItems|minItems|minimum|maximum)"/,
    );
  });

  test("is one object Gemini can constrain, without unions or refs", () => {
    expect(INTERVIEW_REWRITE_JSON_SCHEMA.type).toBe("object");
    expect(INTERVIEW_REWRITE_JSON_SCHEMA.required).toEqual(["result", "suggestedCards"]);
    const encoded = JSON.stringify(INTERVIEW_REWRITE_JSON_SCHEMA);
    expect(encoded).not.toContain('"$ref"');
    expect(encoded).not.toContain('"oneOf"');
    expect(encoded).not.toContain('"anyOf"');
  });
});

describe("estimateReadSeconds", () => {
  test("uses about 350 characters per minute and ignores whitespace", () => {
    expect(estimateReadSeconds("")).toBe(0);
    expect(estimateReadSeconds("あ".repeat(350))).toBe(60);
    expect(estimateReadSeconds(`あ\nい`)).toBe(1);
  });
});
