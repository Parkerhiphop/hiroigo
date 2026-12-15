import { describe, expect, test } from "vitest";

import { guessReading, isKanaOnly } from "@/lib/cards/reading-guess";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";
import type { Morpheme } from "@/lib/tokenize/types";

const token = (surface: string, reading: string, start: number): Morpheme => ({
  surface,
  lemma: surface,
  reading,
  partOfSpeech: "名詞,一般",
  start,
  end: start + surface.length,
});

describe("guessReading", () => {
  test("reads a hiragana word as itself without a tokenizer", () => {
    expect(guessReading("ぬぺぽぴ", null)).toBe("ぬぺぽぴ");
  });

  test("turns a katakana word into hiragana", () => {
    expect(guessReading("ピエン", null)).toBe("ぴえん");
    expect(isKanaOnly("ピエン")).toBe(true);
  });

  test("joins token readings into hiragana", () => {
    expect(guessReading("試験場合", tokenizeWithLexicon("試験場合"))).toBe(
      "しけんばあい",
    );
  });

  test("leaves the reading empty when a token has none", () => {
    expect(
      guessReading("ぴえん顔", [token("ぴえん", "ピエン", 0), token("顔", "", 3)]),
    ).toBe("");
  });

  test("leaves the reading empty when tokens skip part of the word", () => {
    expect(guessReading("推し活", [token("推し", "オシ", 0)])).toBe("");
  });

  test("leaves the reading empty for kanji without tokens", () => {
    expect(guessReading("推し活", null)).toBe("");
    expect(guessReading("  ", null)).toBe("");
  });
});
