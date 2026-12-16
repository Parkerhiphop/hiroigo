import { describe, expect, it } from "vitest";

import { fakeTranslation } from "./fixtures";
import { TRANSLATE_SYSTEM_PROMPT } from "./prompt";
import { translateResponseSchema } from "./schema";

const interpretation = {
  meaningZh: "",
  best: { ja: "確認していただけますか。", register: "丁寧語", whyZh: "客氣的請求。" },
  variants: [
    { ja: "確認してくれる？", register: "タメ口", noteZh: "對朋友說。" },
    { ja: "ご確認いただけますか。", register: "敬語", noteZh: "對客戶說。" },
  ],
};

function response(interpretations: unknown[]) {
  return { interpretations, suggestedCards: [] };
}

describe("translateResponseSchema", () => {
  it("accepts a best line and two other registers", () => {
    expect(translateResponseSchema.safeParse(response([interpretation])).success).toBe(
      true,
    );
  });

  it("rejects a missing best line", () => {
    expect(
      translateResponseSchema.safeParse(response([{ variants: interpretation.variants }]))
        .success,
    ).toBe(false);
  });

  it("rejects duplicate registers", () => {
    const best = { ...interpretation.best, register: "タメ口" };
    expect(
      translateResponseSchema.safeParse(response([{ ...interpretation, best }])).success,
    ).toBe(false);
  });

  it("rejects more than three interpretations", () => {
    const interpretations = Array.from({ length: 4 }, (_, index) => ({
      ...interpretation,
      meaningZh: `解讀 ${index + 1}`,
    }));
    expect(translateResponseSchema.safeParse(response(interpretations)).success).toBe(
      false,
    );
  });
});

it("asks for Taiwan Traditional Chinese, all three registers, and separate interpretations", () => {
  expect(TRANSLATE_SYSTEM_PROMPT).toContain("台灣繁體中文");
  for (const register of ["タメ口", "丁寧語", "敬語"]) {
    expect(TRANSLATE_SYSTEM_PROMPT).toContain(register);
  }
  expect(TRANSLATE_SYSTEM_PROMPT).toMatch(/ambigu.*separat/i);
});

it("requires each ambiguous suggestion to identify its interpretation's best line", () => {
  const ambiguous = fakeTranslation("他走了");
  expect(translateResponseSchema.safeParse(ambiguous).success).toBe(true);
  ambiguous.suggestedCards[0].translation = "亡くなったよ。";
  expect(translateResponseSchema.safeParse(ambiguous).success).toBe(false);
});
