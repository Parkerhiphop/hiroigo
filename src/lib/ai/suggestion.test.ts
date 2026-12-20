import { describe, expect, test } from "vitest";

import { dedupeKey } from "@/lib/cards/dedupe";

import { analysisCards } from "@/lib/ai/analysis-cards";
import { fakeAnalyzeOutput } from "@/lib/ai/fake";
import { markSaved, prepareSuggestion } from "@/lib/ai/suggestion";
import { toAnalyzeView } from "@/lib/ai/view";

describe("prepareSuggestion", () => {
  test("stores the canonical grammar pattern and its dedupe key", () => {
    const card = analysisCards(fakeAnalyzeOutput("文です。"), "").find(
      (card) => card.type === "grammar",
    )!;
    card.pattern = "〜わけにもいかない";
    const prepared = prepareSuggestion(card, 1);
    expect(prepared.pattern).toBe("〜わけにはいかない");
    expect(prepared.dedupeKey).toBe(
      dedupeKey({ type: "grammar", pattern: "〜わけにはいかない" }),
    );
    expect(prepared.spoken).toBe("〜わけにはいかない");
  });

  test("speaks a vocab card by its hiragana reading", () => {
    const prepared = prepareSuggestion(
      analysisCards(fakeAnalyzeOutput("生物"), "")[0]!,
      0,
    );
    expect(prepared.spoken).toBe("せいぶつ");
    expect(prepared.dedupeKey).toBe(
      dedupeKey({ type: "vocab", lemma: "生物", reading: "せいぶつ" }),
    );
  });
});

describe("markSaved", () => {
  test("flags keys that are already stored and leaves new ones unchecked", () => {
    const cards = analysisCards(fakeAnalyzeOutput("文です。"), "");
    const saved = new Map([[cards[0]!.dedupeKey, "card-id"]]);
    const marked = markSaved(cards, saved);
    expect(marked.map((card) => card.cardId)).toEqual(["card-id", null, null, null]);
  });

  test("does not claim an unsaved duplicate has a card", () => {
    const card = prepareSuggestion(analysisCards(fakeAnalyzeOutput("生物"), "")[0]!, 0);
    const marked = markSaved([card, { ...card, index: 1 }], new Map());
    expect(marked.map((item) => item.cardId)).toEqual([null, null]);
  });
});

describe("toAnalyzeView", () => {
  test("hides an inapplicable register and canonicalizes grammar points", () => {
    const response = fakeAnalyzeOutput("貼上的句子。");
    response.result.register = { label: "不適用", noteZh: "" };
    response.result.grammarPoints[0]!.pattern = "〜わけにもいきません";
    const view = toAnalyzeView("source-1", response, new Map());
    expect(view.register).toBeNull();
    expect(view.grammarPoints[0]?.pattern).toBe("〜わけにはいかない");
    expect(view.summaryZh).toContain("貼上的句子");
    expect(view.suggestions[0]?.cardId).toBeNull();
  });

  test("marks a suggestion saved when its dedupe key is already in the library", () => {
    const response = fakeAnalyzeOutput("生物");
    const key = analysisCards(response, "")[0]!.dedupeKey;
    const view = toAnalyzeView("source-1", response, new Map([[key, "card-id"]]));
    expect(view.words[0]?.cardId).toBe("card-id");
    expect(view.words[1]?.cardId).toBeNull();
  });
});
