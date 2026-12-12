import { describe, expect, it } from "vitest";

import { GRAMMAR_TYPE, VOCAB_TYPES, PAIRED_DECK, PROVERB_DECK } from "./mapping";
import { mapImportNote, planImport } from "./import-plan";
import { loadNodeLinderaTokenizer } from "../tokenize/lindera-node";

function note(fields: Record<string, string>, type = VOCAB_TYPES[0], deck = "單字書") {
  return { id: 1, guid: "fake", type, deck, decks: [deck], tags: ["fixture"], fields };
}
const vocab = {
  Expression: "試験[sound:word.mp3]<br>試験を受ける。",
  Reading: "試験[しけん]<br>試験を受ける。[sound:sentence.ogg]",
  Meaning: "考試<br>例：參加考試。",
};

describe("Anki import plan", () => {
  it.each(VOCAB_TYPES)("maps %s and deduplicates the examples", async (type) => {
    await expect(mapImportNote(note(vocab, type))).resolves.toMatchObject({
      card: {
        type: "vocab",
        lemma: "試験",
        reading: "しけん",
        meaning_zh: "考試",
        tags: ["fixture", "單字書", "anki"],
      },
      sounds: ["word.mp3"],
      contexts: [
        {
          snippet: "試験を受ける。",
          translation: "參加考試。",
          sounds: ["sentence.ogg"],
        },
      ],
    });
  });

  it("keeps a verb pair together", async () => {
    await expect(
      mapImportNote(
        note(
          {
            Expression: "動く<br>動かす",
            Reading: "動[うご]く<br>車が動く。<br>動[うご]かす",
          },
          VOCAB_TYPES[1],
          PAIRED_DECK,
        ),
      ),
    ).resolves.toMatchObject({
      card: { lemma: "動く／動かす", reading: "うごく／うごかす" },
      contexts: [{ snippet: "車が動く。" }],
    });
  });

  it("maps grammar fields and preserves notes order", async () => {
    await expect(
      mapImportNote(
        note(
          {
            句型: "～わけにはいかぬ",
            說明: "説明：不能",
            日文: "帰るわけにはいかない。[sound:example.ogg]",
            中文: "不能回家。",
            接续: "接続：動詞",
            注意1: "甲",
            注意2: "",
            注意3: "丙",
            注意4: "丁",
            句型發音: "[sound:grammar.mp3]",
          },
          GRAMMAR_TYPE,
        ),
      ),
    ).resolves.toMatchObject({
      card: {
        type: "grammar",
        pattern: "〜わけにはいかない",
        meaning_zh: "不能",
        notes: "接續：動詞\n\n甲\n\n丙\n\n丁",
      },
      sounds: ["grammar.mp3"],
      contexts: [
        {
          snippet: "帰るわけにはいかない。",
          translation: "不能回家。",
          sounds: ["example.ogg"],
        },
      ],
    });
  });

  it("maps proverbs to sentences and separates the example", async () => {
    await expect(
      mapImportNote(
        note(
          {
            Expression: "001<br>犬も歩けば棒に当たる[sound:main.mp3]",
            Reading: "犬[いぬ]も歩けば棒に当たる<br>例文。[sound:example.mp3]",
            Meaning: "釋義<br>譯文",
          },
          VOCAB_TYPES[1],
          PROVERB_DECK,
        ),
      ),
    ).resolves.toMatchObject({
      card: { type: "sentence", text: "犬も歩けば棒に当たる", meaning_zh: "釋義" },
      sounds: ["main.mp3"],
      contexts: [{ snippet: "例文。", translation: "譯文", sounds: ["example.mp3"] }],
    });
  });

  it("derives one whole headword reading using the same IPADIC files in Node", async () => {
    const tokenizer = await loadNodeLinderaTokenizer();
    const mapped = await mapImportNote(note({ Expression: "試験" }), tokenizer);
    expect(mapped).toMatchObject({
      card: { reading: "しけん", tags: expect.arrayContaining(["reading-derived"]) },
    });
    for (const Expression of ["㐀", "試験会場"]) {
      await expect(mapImportNote(note({ Expression }), tokenizer)).resolves.toEqual({
        error: "reading_unresolved",
      });
    }
  });

  it("marks a headword with an internal space dropped by Lindera as unresolved", async () => {
    const tokenizer = await loadNodeLinderaTokenizer();
    const expression = "漢字 かな";
    await expect(tokenizer.tokenize(expression)).rejects.toThrow(
      "Tokenizer did not cover the sentence.",
    );
    await expect(
      mapImportNote(note({ Expression: expression }), tokenizer),
    ).resolves.toEqual({
      error: "reading_unresolved",
    });
  });

  it("propagates tokenizer failures unrelated to headword coverage", async () => {
    await expect(
      mapImportNote(note({ Expression: "試験" }), {
        async tokenize() {
          throw new Error("Dictionary unavailable");
        },
      }),
    ).rejects.toThrow("Dictionary unavailable");
  });

  it("skips Cloze and unknown types", async () => {
    await expect(mapImportNote(note({ Text: "{{c1::試験}}" }, "Cloze"))).resolves.toEqual(
      { skip: "cloze" },
    );
    await expect(mapImportNote(note({}, "Unknown"))).resolves.toEqual({
      skip: "unmapped",
    });
  });

  it("accounts for existing keys, duplicates in the same file, and completed GUIDs", async () => {
    const mapping = await mapImportNote(note(vocab));
    const item = { guid: "first", mapping };
    const duplicate = { guid: "second", mapping };
    expect(planImport([item, duplicate], new Set(), new Set())).toEqual([
      "new",
      "merged",
    ]);
    if (!("card" in mapping)) throw new Error("Fixture did not map");
    expect(planImport([item], new Set([mapping.card.dedupe_key]), new Set())).toEqual([
      "merged",
    ]);
    expect(
      planImport([item, duplicate], new Set(), new Set(["first", "second"])),
    ).toEqual(["done", "done"]);
  });
});
