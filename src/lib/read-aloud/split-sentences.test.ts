import { describe, expect, test } from "vitest";

import { splitSentences } from "@/lib/read-aloud/split-sentences";

describe("splitSentences", () => {
  test("returns nothing for empty or blank input", () => {
    expect(splitSentences("")).toEqual([]);
    expect(splitSentences("  \n\n  ")).toEqual([]);
  });

  test("keeps a sentence that has no closing punctuation", () => {
    expect(splitSentences("おはようございます")).toEqual(["おはようございます"]);
  });

  test("splits on ideographic periods and keeps them", () => {
    expect(splitSentences("おはようございます。今日はいい天気です。")).toEqual([
      "おはようございます。",
      "今日はいい天気です。",
    ]);
  });

  test("splits on fullwidth and ASCII exclamation and question marks", () => {
    expect(splitSentences("本当！そうですか？Yes! No?")).toEqual([
      "本当！",
      "そうですか？",
      "Yes!",
      "No?",
    ]);
  });

  test("splits on newlines and drops blank lines", () => {
    expect(splitSentences("一行目\n\n二行目\n")).toEqual(["一行目", "二行目"]);
  });

  test("does not split a question that sits inside Japanese quotes", () => {
    expect(
      splitSentences("今日は晴れです。「本当？」と彼女は言った。次の日は雨でした。"),
    ).toEqual(["今日は晴れです。", "「本当？」と彼女は言った。", "次の日は雨でした。"]);
  });

  test("keeps an interview prompt and its closing quote together", () => {
    expect(
      splitSentences(
        "面接官：「志望動機を教えてください。」\n御社の海外事業に携わりたいです。",
      ),
    ).toEqual([
      "面接官：「志望動機を教えてください。」",
      "御社の海外事業に携わりたいです。",
    ]);
  });

  test("does not split nested quotes", () => {
    expect(splitSentences("彼は『大丈夫？』と言った。")).toEqual([
      "彼は『大丈夫？』と言った。",
    ]);
  });

  test("keeps a question mark inside straight double quotes with the sentence", () => {
    expect(splitSentences('She asked "Really?" then left！ Next.')).toEqual([
      'She asked "Really?" then left！',
      "Next.",
    ]);
  });

  test("joins a quoted sentence that spans a newline", () => {
    expect(splitSentences("「これは\n長い引用です。」\n次の文です。")).toEqual([
      "「これは長い引用です。」",
      "次の文です。",
    ]);
  });

  test("absorbs a run of closing punctuation into one sentence", () => {
    expect(splitSentences("えっ！？次です。")).toEqual(["えっ！？", "次です。"]);
  });

  test("trims whitespace around each sentence", () => {
    expect(splitSentences("  今日は晴れです。 \n  明日は雨です。")).toEqual([
      "今日は晴れです。",
      "明日は雨です。",
    ]);
  });

  test("does not emit a punctuation-only fragment", () => {
    expect(splitSentences("。\n今日は晴れです。")).toEqual(["今日は晴れです。"]);
  });
});
