import { expect, test, vi } from "vitest";
import { searchLookup } from "@/lib/lookup/actions";
import { buildCardLookup, type IndexCard, type IndexWeight } from "@/lib/lookup/index";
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
  searchDictionary: async () => [],
  searchDictionaryForms: vi.fn(),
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
    expect(match(actualQuery)).toEqual((await searchLookup(actualQuery)).matches);
  }
});
