import { beforeEach, expect, test, vi } from "vitest";

import { saveDictionaryCard, saveManualCard } from "@/lib/dictionary/actions";
import { searchHistoryDictionary } from "@/lib/dictionary/queries";
import { readSavedMatcher } from "@/lib/lookup/history";
import { saveHistoryLookup, saveHistoryManual } from "@/lib/lookup/save-history-actions";

const id = "17da9977-e85e-4057-83cf-4641a0b52986";
const row = {
  id,
  lemma_key: "傳染病",
  reading_key: "でんせんびょう",
  kind: "vocab",
  card_id: null,
};
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: async () => "user" }));
vi.mock("@/lib/lookup/history", () => ({ readSavedMatcher: vi.fn() }));
vi.mock("@/lib/dictionary/queries", () => ({ searchHistoryDictionary: vi.fn() }));
vi.mock("@/lib/dictionary/actions", () => ({
  saveDictionaryCard: vi.fn(),
  saveManualCard: vi.fn(),
}));

const update = vi.fn();
const entry = {
  id: "dict",
  writing: "伝染病",
  reading: row.reading_key,
  common: true,
  pos: [],
  gloss: "infectious disease",
};

beforeEach(() => {
  vi.resetAllMocks();
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row }),
    update,
  };
  update.mockReturnValue(query);
  db.from.mockReturnValue(query);
  vi.mocked(readSavedMatcher).mockResolvedValue(() => []);
  vi.mocked(searchHistoryDictionary).mockResolvedValue([entry]);
});

test.each(["伝染病", "傳染病"])("links a saved card with writing %s", async (writing) => {
  const match = vi.fn(({ lemma_key }) => (lemma_key === writing ? ["card"] : []));
  vi.mocked(readSavedMatcher).mockResolvedValue(match);
  expect(await saveHistoryLookup(id)).toEqual({ status: "duplicate", cardId: "card" });
  expect(match.mock.calls[0][0]).toMatchObject({ lemma_key: "伝染病" });
  expect(searchHistoryDictionary).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledWith({ card_id: "card" });
});

test("uses the converted history lemma to search and save", async () => {
  vi.mocked(saveDictionaryCard).mockResolvedValue({ status: "added", cardId: "new" });
  expect(await saveHistoryLookup(id)).toEqual({ status: "added", cardId: "new" });
  expect(searchHistoryDictionary).toHaveBeenCalledWith(db, "伝染病", row.reading_key);
  expect(saveDictionaryCard).toHaveBeenCalledWith(
    entry.id,
    { writing: "伝染病", reading: row.reading_key },
    null,
    expect.any(FormData),
  );
  expect(update).toHaveBeenCalledWith({ card_id: "new" });
});

test("prefills converted manual writing and preserves edited form values", async () => {
  vi.mocked(searchHistoryDictionary).mockResolvedValueOnce([]);
  expect(await saveHistoryLookup(id)).toEqual({
    status: "manual",
    writing: "伝染病",
    reading: row.reading_key,
  });
  const form = new FormData();
  form.set("lemma", "傳染病");
  vi.mocked(saveManualCard).mockResolvedValue({ status: "added", cardId: "manual" });
  await saveHistoryManual(id, form);
  expect(vi.mocked(saveManualCard).mock.calls[0][1].get("lemma")).toBe("傳染病");
});
