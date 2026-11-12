import { describe, expect, test } from "vitest";

import { dedupeKey, dedupeKeyForCard, type DedupeInput } from "@/lib/cards/dedupe";

const sentence = "お手数ですが、ご確認いただけますか。";

const cases: {
  name: string;
  left: DedupeInput;
  right: DedupeInput;
  same: boolean;
}[] = [
  {
    name: "same vocab lemma and hiragana reading",
    left: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    right: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    same: true,
  },
  {
    name: "生物 せいぶつ and 生物 なまもの are distinct",
    left: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    right: { type: "vocab", lemma: "生物", reading: "なまもの" },
    same: false,
  },
  {
    name: "katakana reading matches hiragana",
    left: { type: "vocab", lemma: "生物", reading: "セイブツ" },
    right: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    same: true,
  },
  {
    name: "halfwidth katakana reading matches hiragana",
    left: { type: "vocab", lemma: "生物", reading: "ｾｲﾌﾞﾂ" },
    right: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    same: true,
  },
  {
    name: "halfwidth dakuten matches hiragana",
    left: { type: "vocab", lemma: "ガス", reading: "ｶﾞｽ" },
    right: { type: "vocab", lemma: "ガス", reading: "がす" },
    same: true,
  },
  {
    name: "whitespace inside a lemma does not create a second card",
    left: { type: "vocab", lemma: "生 物", reading: "せいぶつ" },
    right: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    same: true,
  },
  {
    name: "whitespace inside a reading does not create a second card",
    left: { type: "vocab", lemma: "生物", reading: "せい ぶつ" },
    right: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    same: true,
  },
  {
    name: "katakana loanword reading is stored as hiragana beside the katakana lemma",
    left: { type: "vocab", lemma: "コーヒー", reading: "コーヒー" },
    right: { type: "vocab", lemma: "コーヒー", reading: "こーひー" },
    same: true,
  },
  {
    name: "a different dictionary form is a different card even with the same reading",
    left: { type: "vocab", lemma: "生物", reading: "せいぶつ" },
    right: { type: "vocab", lemma: "セイブツ", reading: "せいぶつ" },
    same: false,
  },
  {
    name: "vu katakana reading matches the hiragana vu",
    left: { type: "vocab", lemma: "ヴァイオリン", reading: "ヴァイオリン" },
    right: { type: "vocab", lemma: "ヴァイオリン", reading: "ゔぁいおりん" },
    same: true,
  },
  {
    name: "wave dash and fullwidth tilde are the same grammar pattern",
    left: { type: "grammar", pattern: "〜わけにもいかない" },
    right: { type: "grammar", pattern: "～わけにもいかない" },
    same: true,
  },
  {
    name: "ASCII tilde matches the wave dash",
    left: { type: "grammar", pattern: "~わけにもいかない" },
    right: { type: "grammar", pattern: "〜わけにもいかない" },
    same: true,
  },
  {
    name: "grammar whitespace is stripped",
    left: { type: "grammar", pattern: "〜 わけにも いかない" },
    right: { type: "grammar", pattern: "〜わけにもいかない" },
    same: true,
  },
  {
    name: "grammar fullwidth space is stripped",
    left: { type: "grammar", pattern: "〜わけにも\u3000いかない" },
    right: { type: "grammar", pattern: "〜わけにもいかない" },
    same: true,
  },
  {
    name: "a pattern without the tilde is not folded into the tilde form",
    left: { type: "grammar", pattern: "わけにもいかない" },
    right: { type: "grammar", pattern: "〜わけにもいかない" },
    same: false,
  },
  {
    name: "わけにもいかない and わけにはいかない are one grammar card",
    left: { type: "grammar", pattern: "〜わけにもいかない" },
    right: { type: "grammar", pattern: "〜わけにはいかない" },
    same: true,
  },
  {
    name: "the polite わけにはいきません form shares the ない headword",
    left: { type: "grammar", pattern: "〜わけにもいきません" },
    right: { type: "grammar", pattern: "〜わけにはいかない" },
    same: true,
  },
  {
    name: "a different grammar pattern stays different",
    left: { type: "grammar", pattern: "〜わけにはいかない" },
    right: { type: "grammar", pattern: "〜なければならない" },
    same: false,
  },
  {
    name: "swung dash matches the wave dash",
    left: { type: "grammar", pattern: "∼わけにもいかない" },
    right: { type: "grammar", pattern: "〜わけにもいかない" },
    same: true,
  },
  {
    name: "a fullwidth space inside the sample sentence is the same card",
    left: { type: "sentence", text: sentence },
    right: { type: "sentence", text: "お手数ですが、\u3000ご確認いただけますか。" },
    same: true,
  },
  {
    name: "sentences that differ by one particle are not duplicates",
    left: { type: "sentence", text: "これは本です。" },
    right: { type: "sentence", text: "これが本です。" },
    same: false,
  },
  {
    name: "trailing ideographic period does not create a second sentence card",
    left: { type: "sentence", text: "お手数ですが、ご確認いただけますか。" },
    right: { type: "sentence", text: "お手数ですが、ご確認いただけますか" },
    same: true,
  },
  {
    name: "an internal comma is part of the sentence identity",
    left: { type: "sentence", text: "お手数ですが、ご確認いただけますか。" },
    right: { type: "sentence", text: "お手数ですがご確認いただけますか。" },
    same: false,
  },
  {
    name: "trailing fullwidth and ASCII exclamation marks match",
    left: { type: "sentence", text: "本当です！" },
    right: { type: "sentence", text: "本当です!" },
    same: true,
  },
  {
    name: "leading and trailing whitespace on a sentence is ignored",
    left: { type: "sentence", text: "  今日は晴れです。  " },
    right: { type: "sentence", text: "今日は晴れです。" },
    same: true,
  },
  {
    name: "a grammar pattern and a sentence with the same characters do not collide",
    left: { type: "grammar", pattern: "今日は晴れです" },
    right: { type: "sentence", text: "今日は晴れです。" },
    same: false,
  },
  {
    name: "two different sentences stay different",
    left: { type: "sentence", text: "おはようございます。" },
    right: { type: "sentence", text: "こんにちは。" },
    same: false,
  },
  {
    name: "NFKC folds fullwidth latin in a sentence",
    left: { type: "sentence", text: "ＡＢＣです。" },
    right: { type: "sentence", text: "ABCです。" },
    same: true,
  },
];

describe("dedupeKey", () => {
  test.each(cases)("$name", ({ left, right, same }) => {
    const actual = dedupeKey(left) === dedupeKey(right);
    expect(actual).toBe(same);
  });

  test("stores a katakana reading as hiragana and leaves the lemma in katakana", () => {
    const key = dedupeKey({ type: "vocab", lemma: "コーヒー", reading: "コーヒー" });
    expect(key).toContain("コーヒー");
    expect(key).toContain("こーひー");
    expect(key).not.toContain("コーヒー\u001fコーヒー");
  });

  test("canonicalizes grammar tildes to the wave dash", () => {
    expect(dedupeKey({ type: "grammar", pattern: "~わけ" })).toContain("〜わけ");
    expect(dedupeKey({ type: "grammar", pattern: "～わけ" })).toContain("〜わけ");
  });

  test("the form helper and the pure function agree", () => {
    expect(dedupeKeyForCard({ type: "vocab", lemma: "生物", reading: "セイブツ" })).toBe(
      dedupeKey({ type: "vocab", lemma: "生物", reading: "せいぶつ" }),
    );
  });
});
