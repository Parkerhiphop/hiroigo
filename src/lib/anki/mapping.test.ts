import { describe, expect, it } from "vitest";
import { mapNote, previewDedupe, VOCAB_TYPES } from "./mapping.ts";

const vocab = (deck: string, expression: string, reading: string) =>
  mapNote(deck, VOCAB_TYPES[0], { Expression: expression, Reading: reading });

describe("Anki mapping preview", () => {
  it("uses the headword's reading and omits the example sentence from the key", () => {
    expect(
      vocab("單字書", " 会う<br>両親に会う", "会[ア]う<br>両親[りょうしん]に会[あ]う"),
    ).toEqual({
      card: { type: "vocab", lemma: "会う", reading: "あう" },
      paired: false,
    });
    expect(vocab("單字書", "会う", "会う<br>両親[りょうしん]に会[あ]う")).toEqual({
      error: "reading",
      paired: false,
    });
  });

  it("accepts separated spelling variants and rejects a mismatched example as a reading", () => {
    expect(vocab("單字書", "書く・描く", "書[か]く/描[か]く")).toMatchObject({
      card: { reading: "かく/かく" },
    });
    expect(vocab("單字書", "アパート", "アパートアパートに住[す]む")).toEqual({
      error: "reading",
      paired: false,
    });
  });

  it("keeps a verb pair together and discards the proverb's display number", () => {
    expect(
      vocab(
        "自動詞 & 他動詞",
        "動く<br>動かす",
        "動[うご]く<br>車が動く<br>動[うご]かす",
      ),
    ).toEqual({
      card: { type: "vocab", lemma: "動く／動かす", reading: "うごく／うごかす" },
      paired: true,
    });
    expect(mapNote("諺語", VOCAB_TYPES[1], { Expression: "001<br>急がば回れ" })).toEqual({
      card: { type: "sentence", text: "急がば回れ" },
      paired: false,
    });
  });

  it("counts same-package duplicates first, then duplicates from earlier packages", () => {
    const seen = new Set<string>();
    const a = vocab("單字書", "会う", "会[あ]う");
    const b = vocab("單字書", "会う", "アウ");
    expect(previewDedupe([a, b], seen)).toMatchObject({ new: 1, within: 1, across: 0 });
    expect(previewDedupe([b, a, vocab("單字書", "犬", "")], seen)).toEqual({
      new: 0,
      within: 1,
      across: 1,
      unparseable: 1,
      missingReading: 1,
    });
  });
});
