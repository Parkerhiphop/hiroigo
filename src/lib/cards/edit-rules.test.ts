import { describe, expect, it } from "vitest";

import { cardEditPatch, contextEditPatch, hasDuplicateContext } from "./edit-rules";
import { cardEditFromFormData, contextEditFromFormData } from "./schema";

const stored = {
  type: "vocab" as const,
  lemma: "傳染病",
  reading: "でんせんびょう",
  pattern: null,
  text: null,
  dedupe_key: "existing",
};

function fields(values: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) result.set(key, value);
  return result;
}

describe("card edit schema", () => {
  it.each([
    ["vocab", { lemma: "傳染病", reading: "でんせんびょう" }, ["lemma", "reading"]],
    ["grammar", { pattern: "〜そうだ" }, ["pattern"]],
    ["sentence", { text: "雨が降る。" }, ["text"]],
  ] as const)("requires the %s identity and meaning", (type, identity, required) => {
    const valid = { ...identity, meaningZh: "意思", type: "ignored" };
    expect(cardEditFromFormData(fields(valid), type, "old").success).toBe(true);
    for (const key of [...required, "meaningZh"]) {
      const result = cardEditFromFormData(fields({ ...valid, [key]: " " }), type, "old");
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0].path).toEqual([key]);
    }
  });

  it("allows blank imported meanings and retains the length limit", () => {
    for (const meaning of ["", null]) {
      expect(
        cardEditFromFormData(fields({ pattern: "〜そうだ" }), "grammar", meaning).success,
      ).toBe(true);
      expect(
        cardEditFromFormData(
          fields({ pattern: "〜そうだ", meaningZh: "雨".repeat(2001) }),
          "grammar",
          meaning,
        ).success,
      ).toBe(false);
    }
  });
});

describe("card edit patch", () => {
  const edit = {
    type: "vocab" as const,
    lemma: stored.lemma,
    reading: stored.reading,
    meaningZh: "新意思",
    notes: "",
  };

  it("keeps the lookup identity, audio, and dictionary entry for a meaning edit", () => {
    expect(cardEditPatch(stored, edit)).toEqual({ meaning_zh: "新意思", notes: null });
  });

  it("stores a blank meaning as null", () => {
    expect(cardEditPatch(stored, { ...edit, meaningZh: "" })).toEqual({
      meaning_zh: null,
      notes: null,
    });
  });

  it("keeps the audio for a spelling edit but resets the dictionary entry", () => {
    expect(cardEditPatch(stored, { ...edit, lemma: "伝染病" })).toEqual({
      lemma: "伝染病",
      dedupe_key: "vocab\u001f伝染病\u001fでんせんびょう",
      dict_entry_id: null,
      meaning_zh: "新意思",
      notes: null,
    });
  });

  it("clears the audio and dictionary entry when the reading changes", () => {
    expect(cardEditPatch(stored, { ...edit, reading: "かんせん" })).toMatchObject({
      reading: "かんせん",
      audio_clip_id: null,
      dict_entry_id: null,
    });
  });
});

describe("example edits", () => {
  it("requires a snippet and leaves translation and note optional", () => {
    expect(contextEditFromFormData(fields({ snippet: " " })).success).toBe(false);
    expect(contextEditFromFormData(fields({ snippet: " 雨が降る。 " }))).toMatchObject({
      success: true,
      data: { snippet: "雨が降る。", translation: "", contextNote: "" },
    });
  });

  it("compares normalized sentences and excludes the edited example", () => {
    const contexts = [{ id: "one", snippet: "雨が降る。" }];
    expect(hasDuplicateContext(contexts, "雨 が降る！")).toBe(true);
    expect(hasDuplicateContext(contexts, "雨 が降る！", "one")).toBe(false);
    expect(hasDuplicateContext(contexts, "雪が降る。")).toBe(false);
  });

  it("clears audio for a changed snippet and keeps it for a translation or note edit", () => {
    const edit = { snippet: "雨が降る。", translation: "下雨", contextNote: "備註" };
    expect(contextEditPatch(edit, edit.snippet)).toEqual({
      translation: "下雨",
      note: "備註",
    });
    expect(contextEditPatch(edit, "雨が降る！")).toMatchObject({
      snippet: edit.snippet,
      audio_clip_id: null,
    });
  });
});
