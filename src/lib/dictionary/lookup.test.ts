import { expect, test } from "vitest";

import { dictionaryBaseForm, rankDictionaryMatches } from "./lookup";
import { morphemesFromLinderaTokens } from "@/lib/tokenize/lindera";

test("reduces a conjugated word without reducing a phrase to its first word", () => {
  const conjugated = morphemesFromLinderaTokens("食べた", [
    { surface: "食べ", details: ["動詞", "自立", "*", "*", "一段", "連用形", "食べる"] },
    { surface: "た", details: ["助動詞"] },
  ]);
  expect(dictionaryBaseForm("食べた", conjugated)).toBe("食べる");
  const phrase = morphemesFromLinderaTokens("食べたい物", [
    { surface: "食べ", details: ["動詞", "自立", "*", "*", "一段", "連用形", "食べる"] },
    { surface: "たい", details: ["助動詞"] },
    { surface: "物", details: ["名詞"] },
  ]);
  expect(dictionaryBaseForm("食べたい物", phrase)).toBeNull();
});

test("puts surface matches first, then common entries, then sequence number", () => {
  const entries = [
    { kanji: ["食べる"], kana: ["たべる"], common: true, jmdict_seq: 6 },
    { kanji: ["食べた"], kana: ["たべた"], common: false, jmdict_seq: 9 },
    { kanji: ["食べる"], kana: ["たべる"], common: false, jmdict_seq: 1 },
    { kanji: [], kana: ["食べる"], common: true, jmdict_seq: 4 },
  ];
  expect(rankDictionaryMatches(entries, "食べた").map((row) => row.jmdict_seq)).toEqual([
    9, 4, 6, 1,
  ]);
  expect(rankDictionaryMatches(entries, "たべた")[0]?.jmdict_seq).toBe(9);
});
