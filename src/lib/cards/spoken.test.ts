import { describe, expect, test } from "vitest";

import { cardSpokenText } from "@/lib/cards/spoken";

describe("cardSpokenText", () => {
  test("speaks the reading for vocab so homographs differ", () => {
    expect(cardSpokenText({ type: "vocab", lemma: "生物", reading: "せいぶつ" })).toBe(
      "せいぶつ",
    );
    expect(cardSpokenText({ type: "vocab", lemma: "生物", reading: "なまもの" })).toBe(
      "なまもの",
    );
  });

  test("falls back to the lemma when a vocab card has no reading", () => {
    expect(cardSpokenText({ type: "vocab", lemma: "生物", reading: "" })).toBe("生物");
  });

  test("speaks the grammar pattern and the sentence text", () => {
    expect(cardSpokenText({ type: "grammar", pattern: "〜わけだ" })).toBe("〜わけだ");
    expect(cardSpokenText({ type: "sentence", text: "今日は晴れです。" })).toBe(
      "今日は晴れです。",
    );
  });
});
