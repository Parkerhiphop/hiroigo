import { describe, expect, test } from "vitest";

import { dedupeKey } from "@/lib/cards/dedupe";
import {
  cardFormFromFormData,
  cardFormSchema,
  formDedupeKey,
  parseTags,
} from "@/lib/cards/schema";

const context = {
  notes: "",
  tags: "",
  snippet: "",
  translation: "",
  contextNote: "",
};

describe("cardFormSchema", () => {
  test("requires a lemma and a reading for vocab", () => {
    const parsed = cardFormSchema.safeParse({
      type: "vocab",
      lemma: "  ",
      reading: "",
      meaningZh: "生物",
      ...context,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path[0]);
      expect(fields).toContain("lemma");
      expect(fields).toContain("reading");
    }
  });

  test("requires a pattern for grammar", () => {
    const parsed = cardFormSchema.safeParse({
      type: "grammar",
      pattern: "",
      meaningZh: "沒辦法",
      ...context,
    });
    expect(parsed.success).toBe(false);
  });

  test("requires sentence text", () => {
    const parsed = cardFormSchema.safeParse({
      type: "sentence",
      text: "   ",
      meaningZh: "請確認",
      ...context,
    });
    expect(parsed.success).toBe(false);
  });

  test("requires a Chinese gloss", () => {
    const parsed = cardFormSchema.safeParse({
      type: "vocab",
      lemma: "生物",
      reading: "せいぶつ",
      meaningZh: " ",
      ...context,
    });
    expect(parsed.success).toBe(false);
  });

  test("trims a valid vocab card", () => {
    const parsed = cardFormSchema.safeParse({
      type: "vocab",
      lemma: " 生物 ",
      reading: " せいぶつ ",
      meaningZh: " 生物 ",
      ...context,
      snippet: " 生物学は面白い。 ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.type === "vocab") {
      expect(parsed.data.lemma).toBe("生物");
      expect(parsed.data.reading).toBe("せいぶつ");
      expect(parsed.data.snippet).toBe("生物学は面白い。");
    }
  });

  test("reads the same fields from FormData", () => {
    const form = new FormData();
    form.set("type", "grammar");
    form.set("pattern", "〜わけにもいかない");
    form.set("meaningZh", "也沒辦法");
    const parsed = cardFormFromFormData(form);
    expect(parsed.success).toBe(true);
  });

  test("the client and the server share formDedupeKey", () => {
    const parsed = cardFormSchema.parse({
      type: "vocab",
      lemma: "生物",
      reading: "セイブツ",
      meaningZh: "生物",
      ...context,
    });
    expect(formDedupeKey(parsed)).toBe(
      dedupeKey({ type: "vocab", lemma: "生物", reading: "せいぶつ" }),
    );
  });
});

describe("parseTags", () => {
  test("splits on commas, drops blanks, and de-duplicates", () => {
    expect(parseTags(" N1、生物, N1 , ")).toEqual(["N1", "生物"]);
  });
});
