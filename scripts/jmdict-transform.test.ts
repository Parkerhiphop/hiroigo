import { expect, test } from "vitest";

import { transformDictionary } from "./jmdict-transform.ts";

test("keeps trimmed, unique forms, priority and the first three English senses", () => {
  const sense = {
    partOfSpeech: [" n "],
    gloss: [
      { lang: "eng", text: " surmise " },
      { lang: "ger", text: "Vermutung" },
      { lang: "eng", text: "conjecture" },
      { lang: "eng", text: "guess" },
      { lang: "eng", text: "inference" },
    ],
  };
  expect(
    transformDictionary({
      words: [
        {
          id: "123",
          kanji: [
            { text: " 忖度 ", common: false },
            { text: "忖度", common: false },
          ],
          kana: [{ text: " そんたく ", common: true }],
          sense: [sense, sense, sense, sense],
        },
        {
          id: "124",
          kanji: [],
          kana: [{ text: "ほとり", common: false }],
          sense: [sense],
        },
      ],
    }),
  ).toEqual([
    {
      jmdict_seq: 123,
      kanji: ["忖度"],
      kana: ["そんたく"],
      common: true,
      senses: Array.from({ length: 3 }, () => ({
        pos: ["n"],
        gloss: ["surmise", "conjecture", "guess"],
      })),
    },
    {
      jmdict_seq: 124,
      kanji: [],
      kana: ["ほとり"],
      common: false,
      senses: [{ pos: ["n"], gloss: ["surmise", "conjecture", "guess"] }],
    },
  ]);
});
