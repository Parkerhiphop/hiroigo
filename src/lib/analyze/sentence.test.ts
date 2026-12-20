import { expect, test } from "vitest";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";
import { isTranslatableSentence, shouldAutoTranslateSentence } from "./sentence";

test.each([
  ["明日の便に振り替えて。", true],
  ["明日の便に振り替えて。\n明日は晴れ。", false],
  ["明日。", false],
  ["明日", false],
  ["明日の便", false],
  ["你今天很累嗎？", false],
  ["明日、便、試験、台風、飛行機、欠航、場合、振り替える", false],
  ["明日，便,試験／台風/飛行機 欠航 場合 振り替える", false],
  ["明日の便に、振り替えて。", true],
] as const)("classifies %s", (text, expected) => {
  expect(isTranslatableSentence(text, tokenizeWithLexicon(text))).toBe(expected);
});

test("auto-translates through 500 code points", () => {
  expect(shouldAutoTranslateSentence("𠮷".repeat(500))).toBe(true);
  expect(shouldAutoTranslateSentence("𠮷".repeat(501))).toBe(false);
});
