import { beforeEach, expect, test, vi } from "vitest";

import { matchLocalSentence } from "@/lib/analyze/actions";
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
