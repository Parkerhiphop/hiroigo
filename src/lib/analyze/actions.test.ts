import { beforeEach, expect, test, vi } from "vitest";

import { lookupUnmatchedSpans, matchLocalSentence } from "@/lib/analyze/actions";
import { searchSentenceDictionary } from "@/lib/dictionary/queries";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import { recordLookupInput } from "@/lib/lookup/history";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";

const db = vi.hoisted(() => ({
  from: vi.fn((table: string) => ({
    select: () => (table === "card" ? { in: () => table } : table),
  })),
  selectAll: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: async () => "user" }));
vi.mock("@/lib/supabase/select-all", () => ({ selectAll: db.selectAll }));
vi.mock("@/lib/dictionary/queries", () => ({
  dictionaryArray: vi.fn(),
  searchSentenceDictionary: vi.fn(),
}));
vi.mock("@/lib/lookup/bump", () => ({ bumpLookupKeys: vi.fn() }));
vi.mock("@/lib/lookup/history", () => ({ recordLookupInput: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  db.selectAll.mockImplementation((table) =>
    Promise.resolve({
      data:
        table === "card"
          ? [
              {
                id: "card",
                type: "vocab",
                lemma: "試験",
                reading: "しけん",
                pattern: null,
                meaning_zh: "考試",
              },
            ]
          : [
              {
                card_id: "card",
                kind: "vocab",
                lemma_key: "試験",
                reading_key: "しけん",
                lookup_count: 3,
                last_looked_up_at: "2026-12-18T12:00:00Z",
              },
            ],
      error: null,
    }),
  );
});

test("replay matches the current library without writing lookup counts or skipping uncounted keys", async () => {
  const text = "試験を。";
  const result = await matchLocalSentence({
    text,
    tokens: tokenizeWithLexicon(text),
    replay: true,
  });
  expect(result).toMatchObject({
    ok: true,
    analysis: { matches: [{ cardId: "card", lookupCount: 3 }], skip: [] },
  });
  expect(bumpLookupKeys).not.toHaveBeenCalled();
  expect(recordLookupInput).not.toHaveBeenCalled();
});

test("ordinary local analysis still records lookups and skips the counted keys for AI", async () => {
  const text = "試験を。";
  vi.mocked(bumpLookupKeys).mockResolvedValue(
    new Map([["vocab\u001f試験\u001fしけん", 4]]),
  );
  const result = await matchLocalSentence({ text, tokens: tokenizeWithLexicon(text) });
  expect(result).toMatchObject({
    ok: true,
    analysis: {
      matches: [{ cardId: "card", lookupCount: 4 }],
      skip: ["vocab\u001f試験\u001fしけん"],
    },
  });
  expect(bumpLookupKeys).toHaveBeenCalledOnce();
  expect(recordLookupInput).toHaveBeenCalledWith(db, "user", text);
});

test("retains the original spelling of converted spans for dictionary fallback", async () => {
  vi.mocked(bumpLookupKeys).mockResolvedValue(new Map());
  const text = "伝染病がある。";
  const original = "傳染病がある。";
  expect(
    await matchLocalSentence({ text: original, tokens: tokenizeWithLexicon(text) }),
  ).toMatchObject({
    ok: true,
    analysis: {
      text,
      unmatched: [
        { surface: "伝染病", lemma: "伝染病", originalSurface: "傳染病" },
        { surface: "ある", lemma: "ある" },
      ],
    },
  });
  expect(recordLookupInput).toHaveBeenCalledWith(db, "user", text);
});

test("retries original sentence spellings only for converted dictionary misses", async () => {
  const old = {
    id: "old",
    writing: "傳染病",
    reading: "でんせんびょう",
    pos: [],
    gloss: "test",
    common: true,
  };
  const modern = { ...old, id: "modern", writing: "学校", reading: "がっこう" };
  const search = vi.mocked(searchSentenceDictionary);
  search.mockResolvedValueOnce([null, modern]).mockResolvedValueOnce([old]);
  expect(
    await lookupUnmatchedSpans([
      {
        lemma: "伝染病",
        surface: "伝染病",
        reading: "デンセンビョウ",
        originalSurface: "傳染病",
      },
      { lemma: "学校", surface: "学校", reading: "ガッコウ", originalSurface: "學校" },
    ]),
  ).toEqual({ ok: true, hits: [{ ...old, query: "傳染病" }, modern] });
  expect(search.mock.calls[1][1]).toEqual([
    { lemma: "傳染病", surface: "傳染病", reading: "デンセンビョウ" },
  ]);
});
