import { expect, test, vi } from "vitest";

import { enrichDictionaryCard, dictionaryCardSchema } from "./enrich";
import { FakeAiProvider } from "@/lib/ai/fake";

test("requires meaningful text in all three fields", () => {
  expect(
    dictionaryCardSchema.safeParse({
      meaningZh: " ",
      snippet: "例文。",
      translation: "例句。",
    }).success,
  ).toBe(false);
  expect(
    dictionaryCardSchema.safeParse({
      meaningZh: "揣測",
      snippet: "相手の意向を忖度した。",
      translation: "揣測了對方的意向。",
    }).success,
  ).toBe(true);
});

test("logs a dictionary completion and returns a manual fallback on failure", async () => {
  const provider = new FakeAiProvider();
  const log = vi.fn();
  const entry = {
    writing: "忖度",
    reading: "そんたく",
    senses: [{ pos: ["n"], gloss: ["surmise"] }],
  };
  expect(await enrichDictionaryCard(provider, entry, log)).toMatchObject({
    ok: true,
    data: { meaningZh: expect.any(String) },
  });
  expect(
    await enrichDictionaryCard(provider, { ...entry, writing: "失敗測試" }, log),
  ).toEqual({ ok: false });
  expect(log).toHaveBeenCalledTimes(2);
  vi.spyOn(provider, "complete").mockResolvedValue({
    ok: true,
    text: "{}",
    usage: { provider: "fake", model: "fake", inputTokens: 1, outputTokens: 1 },
  });
  expect(await enrichDictionaryCard(provider, entry, log)).toEqual({ ok: false });
});
