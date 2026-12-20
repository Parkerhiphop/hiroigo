import { describe, expect, test } from "vitest";

import { fakeAnalyzeOutput } from "@/lib/ai/fake";
import { extractJsonText, parseAnalyzeResponse, repairUserPrompt } from "@/lib/ai/parse";

describe("parseAnalyzeResponse", () => {
  test("parses a raw JSON string", () => {
    const parsed = parseAnalyzeResponse(JSON.stringify(fakeAnalyzeOutput("今日")));
    expect(parsed.ok).toBe(true);
  });

  test("strips a markdown fence before parsing", () => {
    const raw = "```json\n" + JSON.stringify(fakeAnalyzeOutput("今日")) + "\n```";
    expect(extractJsonText(raw).startsWith("{")).toBe(true);
    expect(parseAnalyzeResponse(raw).ok).toBe(true);
  });

  test("reports a path when a required card field is missing", () => {
    const body = fakeAnalyzeOutput("今日は晴れです。");
    body.suggestedCards[0] = {
      ...body.suggestedCards[0]!,
      type: "vocab",
      lemma: "今日",
      reading: "",
    };
    const parsed = parseAnalyzeResponse(JSON.stringify(body));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues.some((issue) => issue.includes("reading"))).toBe(true);
    }
  });

  test("treats prose as invalid JSON", () => {
    const parsed = parseAnalyzeResponse("not json");
    expect(parsed.ok).toBe(false);
  });
});

describe("repairUserPrompt", () => {
  test("includes the issues and the original input", () => {
    const prompt = repairUserPrompt("私は学生です。", "{", ["response: not json"]);
    expect(prompt).toContain("response: not json");
    expect(prompt).toContain("私は学生です。");
  });
});
