import { expect, test } from "vitest";

import { JAPANESE_KANJI, normalizeJapaneseInput, toJapaneseKanji } from "./japanese";

test.each([
  ["傳染病", "伝染病"],
  ["學校", "学校"],
  ["說明", "説明"],
  ["溫泉", "温泉"],
  ["每日", "毎日"],
  ["經濟", "経済"],
  ["伝染病、学校、説明、温泉、毎日、経済", "伝染病、学校、説明、温泉、毎日、経済"],
  ["かなカナABC123！𠮷😀", "かなカナABC123！𠮷😀"],
  ["畫莊驅鬥鋪鹽", "画荘駆闘舗塩"],
  ["裡眾汙啟豬廚踴頰剝尙册靑强减凉簞", "裏衆汚啓猪厨踊頬剥尚冊青強減涼箪"],
  ["龍填檜濾竈凛曾濤禰穎蘆枡輛礪暨蔣勻醱", "龍填檜濾竈凛曾濤禰穎蘆枡輛礪暨蔣勻醱"],
])("converts %s to %s", (original, expected) => {
  const converted = toJapaneseKanji(original);
  expect(converted).toBe(expected);
  expect(converted.length).toBe(original.length);
  expect([...converted]).toHaveLength([...original].length);
});

test("the table has distinct keys, preserves offsets, and is idempotent", () => {
  const keys = new Set(JAPANESE_KANJI.map(([old]) => old));
  expect(keys.size).toBe(JAPANESE_KANJI.length);
  for (const [old, modern] of JAPANESE_KANJI) {
    expect([...old]).toHaveLength(1);
    expect([...modern]).toHaveLength(1);
    expect(modern).toHaveLength(old.length);
    expect(keys.has(modern)).toBe(false);
    expect(toJapaneseKanji(old)).toBe(modern);
    expect(toJapaneseKanji(toJapaneseKanji(old))).toBe(modern);
  }
});

test("decides whether to convert using the original input", () => {
  const chinese = "你想學日文？我會說明。";
  expect(normalizeJapaneseInput(chinese)).toBe(chinese);
  expect(normalizeJapaneseInput("説明と學校")).toBe("説明と学校");
  expect(normalizeJapaneseInput("會議")).toBe("會議");
});
