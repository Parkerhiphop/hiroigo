import { describe, expect, test } from "vitest";

import { matchSentence } from "@/lib/analyze/match";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";

describe("fake tokenizer", () => {
  test("splits the acceptance sentence the way IPADIC does", () => {
    const text = "試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。";
    const tokens = tokenizeWithLexicon(text);
    expect(tokens.map((token) => token.surface).join("")).toBe(text);
    expect(tokens.map((token) => token.surface)).toEqual([
      "試験",
      "を",
      "諦める",
      "わけ",
      "に",
      "は",
      "いか",
      "ない",
      "。",
      "ぐだぐだしてる",
      "場合",
      "じゃ",
      "ない",
      "。",
    ]);
    expect(tokens.find((token) => token.surface === "いか")?.lemma).toBe("いく");
  });

  test("the fake tokens still find the grammar card", () => {
    const tokens = tokenizeWithLexicon("試験を諦めるわけにはいかない。");
    const result = matchSentence(tokens, [
      {
        id: "wake",
        type: "grammar",
        lemma: null,
        reading: null,
        pattern: "〜わけにはいかない",
        meaningZh: "不能…",
        lookupCount: 0,
      },
    ]);
    expect(result.matches.map((match) => match.headline)).toEqual(["〜わけにはいかない"]);
    expect(result.unmatched.map((span) => span.lemma)).toEqual(["試験", "諦める"]);
  });
});
