import { expect, test, vi } from "vitest";
import { lookupDictionary, openLookupCard, searchLookup } from "@/lib/lookup/actions";
import { bumpLookupRow } from "@/lib/lookup/bump";
import {
  buildCardLookup,
  matchLookupForms,
  type IndexCard,
  type IndexWeight,
} from "@/lib/lookup/index";
import { searchDictionaryForms } from "@/lib/dictionary/queries";
import { dictionaryBaseForm } from "@/lib/dictionary/lookup";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";

const fake = vi.hoisted(() => ({ from: vi.fn(), selectAll: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/lookup/bump", () => ({ bumpLookupRow: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: fake.from }),
}));
vi.mock("@/lib/supabase/session", () => ({ getUserId: async () => "user" }));
vi.mock("@/lib/supabase/select-all", () => ({ selectAll: fake.selectAll }));
vi.mock("@/lib/dictionary/queries", () => ({
  searchDictionaryForms: vi.fn(async (_client, query) => ({
    matches: [],
    dictionary: [],
    dictionaryQuery: query,
  })),
}));

test("the server and browser return identical ordered matches for twenty inputs including a base form", async () => {
  const vocab: IndexCard = {
    id: "1",
    type: "vocab",
    lemma: "食べる",
    reading: "たべる",
    pattern: null,
    text: null,
    meaning_zh: "吃",
  };
  const cards: IndexCard[] = [
    vocab,
    { ...vocab, id: "2" },
    { ...vocab, id: "3", reading: "タベル" },
    {
      ...vocab,
      id: "4",
      type: "grammar",
      lemma: null,
      reading: null,
      pattern: "〜食べるわけにはいかない",
      meaning_zh: "不能吃",
    },
    {
      ...vocab,
      id: "5",
      type: "sentence",
      lemma: null,
      reading: null,
      text: "ご飯を食べる",
      meaning_zh: "吃飯",
    },
  ];
  const lookups: IndexWeight[] = [
    {
      card_id: null,
      kind: "vocab",
      lemma_key: "食べる",
      reading_key: "",
      lookup_count: 5,
      last_looked_up_at: "2026-12-01",
    },
    {
      card_id: "4",
      kind: "grammar",
      lemma_key: "〜食べるわけにはいかない",
      reading_key: "",
      lookup_count: 5,
      last_looked_up_at: "2026-12-02",
    },
  ];
  fake.from.mockImplementation((table) => ({ select: () => table }));
  fake.selectAll.mockImplementation((table) =>
    Promise.resolve({ data: table === "card" ? cards : lookups, error: null }),
  );
  const match = buildCardLookup({ cards, lookups });
  for (const query of [
    "食",
    "食べる",
    "たべる",
    "タベル",
    "吃",
    "飯",
    "ご飯",
    "わけ",
    "〜わけ",
    "不能",
    "いかない",
    "食べ",
    "べる",
    "食べた",
    "走る",
    "猫",
    "ねこ",
    "吃飯",
    "　食　",
    "ごはん",
  ]) {
    const base = dictionaryBaseForm(query, tokenizeWithLexicon(query));
    const actualQuery = match(query).length ? query : (base ?? query);
    expect(match(actualQuery)).toEqual((await searchLookup(query, base)).matches);
  }
});

test("merges converted matches first, dedupes, and caps the list at eight", async () => {
  const card = {
    type: "vocab" as const,
    reading: "でんせんびょう",
    pattern: null,
    text: null,
  };
  const cards = [
    { ...card, id: "modern", lemma: "伝染病", meaning_zh: "傳染病" },
    ...Array.from({ length: 9 }, (_, index) => ({
      ...card,
      id: `old-${index}`,
      lemma: "傳染病",
      meaning_zh: null,
    })),
  ];
  fake.selectAll.mockImplementation(async (table) => ({
    data: table === "card" ? cards : [],
  }));
  const { matches: local } = matchLookupForms(
    buildCardLookup({ cards, lookups: [] }),
    "傳染病",
    "伝染病",
  );
  expect(local).toHaveLength(8);
  expect(local[0].cardId).toBe("modern");
  expect(new Set(local.map(({ cardId }) => cardId)).size).toBe(8);
  expect(await searchLookup("傳染病")).toMatchObject({
    matches: local,
    convertedQuery: "伝染病",
  });

  fake.selectAll.mockImplementation(async (table) => ({
    data: table === "card" ? cards.slice(1) : [],
  }));
  expect((await searchLookup("傳染病")).convertedQuery).toBeUndefined();
});

test.each([lookupDictionary, searchLookup])(
  "tries the original dictionary form only after a converted miss (%p)",
  async (lookup) => {
    fake.selectAll.mockResolvedValue({ data: [] });
    const hit = {
      matches: [],
      dictionary: [
        {
          id: "entry",
          writing: "傳染病",
          query: "傳染病",
          reading: "でんせんびょう",
          common: true,
          gloss: "test",
          pos: [],
        },
      ],
      dictionaryQuery: "傳染病",
    };
    const search = vi.mocked(searchDictionaryForms);
    search
      .mockReset()
      .mockResolvedValueOnce({ matches: [], dictionary: [], dictionaryQuery: "伝染病" })
      .mockResolvedValueOnce(hit);
    expect(await lookup("傳染病", "伝染病")).toMatchObject(hit);
    expect(search.mock.calls.map(([, query, base]) => [query, base])).toEqual([
      ["伝染病", null],
      ["傳染病", null],
    ]);
    search.mockReset().mockResolvedValueOnce({
      ...hit,
      dictionaryQuery: "伝染病",
      dictionary: [{ ...hit.dictionary[0], writing: "伝染病", query: "伝染病" }],
    });
    expect(await lookup("傳染病", null)).toMatchObject({
      convertedQuery: "伝染病",
      dictionaryQuery: "伝染病",
    });
    expect(search).toHaveBeenCalledOnce();
  },
);

test("opening an old-spelling card bumps the lookup key for its saved writing", async () => {
  fake.from.mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { id: "old-card", type: "vocab", lemma: "傳染病", reading: "でんせんびょう" },
    }),
  });

  expect(await openLookupCard("old-card")).toMatchObject({ ok: true });
  expect(bumpLookupRow).toHaveBeenCalledWith(expect.anything(), {
    kind: "vocab",
    lemmaKey: "傳染病",
    readingKey: "でんせんびょう",
    cardId: "old-card",
  });
});
