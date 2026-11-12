import { describe, expect, test } from "vitest";

import { ANALYZE_FIXTURES } from "@/lib/ai/fixtures";
import { ANALYZE_SYSTEM_PROMPT } from "@/lib/ai/prompt";

describe("ANALYZE_FIXTURES", () => {
  test("covers word lists, mistakes, a passage, 就活, and mixed language", () => {
    expect(ANALYZE_FIXTURES.length).toBeGreaterThanOrEqual(20);
    const ids = ANALYZE_FIXTURES.map((fixture) => fixture.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const fixture of ANALYZE_FIXTURES) {
      expect(fixture.input.trim().length).toBeGreaterThan(0);
    }
    const kinds = new Set(ANALYZE_FIXTURES.map((fixture) => fixture.kind));
    expect(kinds).toEqual(
      new Set(["words", "sentence", "passage", "interview", "mixed"]),
    );
    const blob = ANALYZE_FIXTURES.map((fixture) => fixture.input).join("\n");
    expect(blob).toContain("わけにもいかない");
    expect(blob).toContain("見ましたでした");
    expect(blob).toContain("御社");
    expect(blob).toContain("オンボーディング");
    expect(blob).toContain("這個句子");
  });
});

describe("ANALYZE_SYSTEM_PROMPT", () => {
  test("asks for Taiwan Traditional Chinese and the canonical わけ pattern", () => {
    expect(ANALYZE_SYSTEM_PROMPT).toContain("Traditional Chinese");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("〜わけにはいかない");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("タメ口");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("suggestedCards");
  });
});
