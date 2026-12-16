import { createClient } from "@supabase/supabase-js";
import { expect, test, vi } from "vitest";

import { sameDictionaryEntry } from "@/lib/dictionary/lookup";
import { searchSentenceDictionary } from "@/lib/dictionary/queries";
import type { Database } from "@/lib/supabase/database.types";

vi.mock("server-only", () => ({}));

const fixture = [
  { kanji: ["便"], kana: ["べん"], common: true },
  { kanji: ["便"], kana: ["たより", "びん"], common: false },
  { kanji: ["明日"], kana: ["あした", "あす", "みょうにち"], common: true },
  { kanji: ["欠航"], kana: ["けっこう"], common: true },
].map((entry, index) => ({
  ...entry,
  id: String(index),
  jmdict_seq: index + 1,
  senses: [{ pos: ["n"], gloss: ["fixture"] }],
}));

function mockDictionary(rows = fixture) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(rows));
  const client = createClient<Database>("http://localhost:54321", "test-key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, fetch };
}

test("prefers the token reading only for dictionary forms and looks up repeated lemmas together", async () => {
  const { client, fetch } = mockDictionary();
  const hits = await searchSentenceDictionary(client, [
    { surface: "便", lemma: "便", reading: "ビン" },
    { surface: "便", lemma: "便", reading: "ベン" },
    { surface: "便の", lemma: "便", reading: "ビン" },
    { surface: "明日", lemma: "明日", reading: "アス" },
  ]);
  expect(hits.map((hit) => hit?.reading)).toEqual(["びん", "べん", "べん", "あす"]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const url = new URL(String(fetch.mock.calls[0][0]));
  expect(url.searchParams.get("or")?.match(/便/g)).toHaveLength(2);
});

test("queries at most 30 distinct lemmas and keeps later repeats of admitted lemmas", async () => {
  const { client, fetch } = mockDictionary();
  const span = (lemma: string) => ({ surface: lemma, lemma, reading: "" });
  const hits = await searchSentenceDictionary(client, [
    span("便"),
    span("便"),
    ...Array.from({ length: 29 }, (_, index) => span(`語${index}`)),
    span("欠航"),
    span("便"),
  ]);
  expect(hits).toHaveLength(33);
  expect(hits.slice(0, 2).map((hit) => hit?.writing)).toEqual(["便", "便"]);
  expect(hits[31]).toBeNull();
  expect(hits[32]?.writing).toBe("便");
  const url = new URL(String(fetch.mock.calls[0][0]));
  expect(url.searchParams.get("or")).not.toContain("欠航");
  expect(url.searchParams.get("or")).toContain("語28");
});

test("requires one entry to contain the writing and both readings", () => {
  const sameEntry = sameDictionaryEntry(fixture);
  expect(sameEntry("明日", "あす", "あした")).toBe(true);
  expect(sameEntry("便", "べん", "びん")).toBe(false);
  expect(sameEntry("翌日", "あす", "あした")).toBe(false);
});
