import { describe, expect, test } from "vitest";

import { dedupeKey } from "@/lib/cards/dedupe";

import { fakeAnalyzeOutput } from "@/lib/ai/fake";
import { markSaved, prepareSuggestion } from "@/lib/ai/suggestion";
import { toAnalyzeView } from "@/lib/ai/view";

describe("prepareSuggestion", () => {
  test("stores the canonical grammar pattern and its dedupe key", () => {
    const card = fakeAnalyzeOutput("x").suggestedCards[1]!;
    card.pattern = "〜わけにもいかない";
    const prepared = prepareSuggestion(card, 1);
    expect(prepared.pattern).toBe("〜わけにはいかない");
    expect(prepared.dedupeKey).toBe(
      dedupeKey({ type: "grammar", pattern: "〜わけにはいかない" }),
    );
    expect(prepared.spoken).toBe("〜わけにはいかない");
  });

  test("speaks a vocab card by its hiragana reading", () => {
    const prepared = prepareSuggestion(fakeAnalyzeOutput("x").suggestedCards[0]!, 0);
    expect(prepared.spoken).toBe("せいぶつ");
    expect(prepared.dedupeKey).toBe(
      dedupeKey({ type: "vocab", lemma: "生物", reading: "せいぶつ" }),
    );
  });
});

describe("markSaved", () => {
  test("flags keys that are already stored and leaves new ones unchecked", () => {
    const cards = fakeAnalyzeOutput("x").suggestedCards.map((card, index) =>
      prepareSuggestion(card, index),
    );
    const saved = new Set([cards[0]!.dedupeKey]);
    const marked = markSaved(cards, saved);
    expect(marked.map((card) => card.saved)).toEqual([true, false, false]);
  });

  test("treats a second copy of a new key as already taken", () => {
    const card = prepareSuggestion(fakeAnalyzeOutput("x").suggestedCards[0]!, 0);
    const marked = markSaved([card, { ...card, index: 1 }], new Set());
    expect(marked.map((item) => item.saved)).toEqual([false, true]);
  });
});

describe("toAnalyzeView", () => {
  test("hides an inapplicable register and canonicalizes grammar points", () => {
    const response = fakeAnalyzeOutput("貼上的句子");
    response.result.register = { label: "不適用", noteZh: "" };
    response.result.grammarPoints[0]!.pattern = "〜わけにもいきません";
    const view = toAnalyzeView("source-1", response, new Set());
    expect(view.register).toBeNull();
    expect(view.grammarPoints[0]?.pattern).toBe("〜わけにはいかない");
    expect(view.summaryZh).toContain("貼上的句子");
    expect(view.suggestions[0]?.saved).toBe(false);
  });

  test("marks a suggestion saved when its dedupe key is already in the library", () => {
    const response = fakeAnalyzeOutput("生物");
    const key = prepareSuggestion(response.suggestedCards[0]!, 0).dedupeKey;
    const view = toAnalyzeView("source-1", response, new Set([key]));
    expect(view.suggestions[0]?.saved).toBe(true);
    expect(view.suggestions[1]?.saved).toBe(false);
  });
});
