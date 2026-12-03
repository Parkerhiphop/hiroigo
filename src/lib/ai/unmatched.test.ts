import { describe, expect, test } from "vitest";

import { fakeUnmatchedAnalyze } from "@/lib/ai/fake";
import { analyzeMissesUserPrompt } from "@/lib/ai/prompt";
import { analyzeResponseSchema } from "@/lib/ai/schema";
import { lookupKeysAfterAnalyze, withoutSkippedKeys } from "@/lib/lookup/keys";

describe("unmatched AI fixture", () => {
  test("the misses prompt parses as the existing analyze envelope", () => {
    const prompt = analyzeMissesUserPrompt(
      "試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。",
      ["ぐだぐだしてる", "場合"],
    );
    const output = fakeUnmatchedAnalyze(prompt);
    expect(analyzeResponseSchema.parse(output)).toBeTruthy();
    expect(output.result.words.map((word) => word.baseForm)).toEqual([
      "ぐだぐだしてる",
      "場合",
    ]);
    expect(output.suggestedCards.map((card) => card.lemma)).toEqual([
      "ぐだぐだしてる",
      "場合",
    ]);
    const keys = lookupKeysAfterAnalyze({
      ok: true,
      text: "試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。",
      words: output.result.words,
    });
    expect(
      withoutSkippedKeys(keys, new Set(["vocab\u001f試験\u001fしけん"])).map(
        (key) => key.lemmaKey,
      ),
    ).toEqual(["ぐだぐだしてる", "場合"]);
    expect(
      lookupKeysAfterAnalyze({
        ok: false,
        text: "試験を諦めるわけにはいかない。",
        words: output.result.words,
      }),
    ).toEqual([]);
  });
});
