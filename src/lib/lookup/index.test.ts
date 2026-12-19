import { expect, test } from "vitest";
import {
  buildCardLookup,
  sameVersion,
  applyLookupPatch,
  type LookupIndex,
} from "@/lib/lookup/index";
import { rankLookupMatches, weightForCard } from "@/lib/lookup/rank";
import { mergeDictionaryEntries } from "@/lib/dictionary/lookup";

const version = { count: 1, latest: "2026-12-01" };
const cards = [
  {
    id: "a",
    type: "vocab",
    lemma: "食べる",
    reading: "たべる",
    pattern: null,
    text: null,
    meaning_zh: "吃",
  },
  {
    id: "b",
    type: "vocab",
    lemma: "食べる",
    reading: "たべる",
    pattern: null,
    text: null,
    meaning_zh: "吃",
  },
  {
    id: "c",
    type: "grammar",
    lemma: null,
    reading: null,
    pattern: "〜わけにはいかない",
    text: null,
    meaning_zh: "不能",
  },
  {
    id: "d",
    type: "sentence",
    lemma: null,
    reading: null,
    pattern: null,
    text: "ご飯を食べる。",
    meaning_zh: "吃飯",
  },
] as const;
const lookups = [
  {
    card_id: null,
    kind: "vocab",
    lemma_key: "食べる",
    reading_key: "",
    lookup_count: 4,
    last_looked_up_at: "2026-12-01",
  },
  {
    card_id: "c",
    kind: "grammar",
    lemma_key: "〜わけにはいかない",
    reading_key: "",
    lookup_count: 2,
    last_looked_up_at: "2026-12-02",
  },
];
const index: LookupIndex = {
  cards: [...cards],
  lookups,
  versions: { cards: version, lookups: version },
};

test("matches the previous server ranking for twenty queries", () => {
  const weights = lookups.map((row) => ({
    cardId: row.card_id,
    kind: row.kind === "grammar" ? ("grammar" as const) : ("vocab" as const),
    lemmaKey: row.lemma_key,
    readingKey: row.reading_key,
    lookupCount: row.lookup_count,
    lastLookedUpAt: row.last_looked_up_at,
  }));
  const previous = cards.map((card) => ({
    ...card,
    meaningZh: card.meaning_zh,
    ...weightForCard(card, weights),
  }));
  const local = buildCardLookup(index);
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
    expect(local(query).map(({ cardId, lookupCount }) => [cardId, lookupCount])).toEqual(
      rankLookupMatches(previous, query).map((card) => [card.id, card.lookupCount]),
    );
  }
  expect(local("食べた")).toEqual([]);
  expect(local("食べる")[0].cardId).toBe("a");
});

test("compares counts and timestamps independently", () => {
  expect(sameVersion(version, { ...version })).toBe(true);
  expect(sameVersion(version, { ...version, count: 2 })).toBe(false);
  expect(sameVersion(version, { ...version, latest: "2026-12-03" })).toBe(false);
});

test("patches cards and authoritative lookup counts", () => {
  const added = { ...cards[0], id: "e", lemma: "走る" };
  const updated = applyLookupPatch(index, {
    cards: [added],
    lookups: [{ ...lookups[0], card_id: "e", lemma_key: "走る", lookup_count: 5 }],
  });
  expect(buildCardLookup(updated)("走る")[0]).toMatchObject({
    cardId: "e",
    lookupCount: 5,
  });
  expect(buildCardLookup(index)("走る")).toEqual([]);
});

test("merges original and base dictionary entries, deduplicates and limits", () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    kanji: ["走る"],
    kana: ["はしる"],
    common: i % 2 === 0,
    jmdict_seq: i,
  }));
  const original = { ...rows[5], kanji: ["走った"] };
  expect(
    mergeDictionaryEntries([original], rows, "走った", "走る").map((row) => row.id),
  ).toEqual(["5", "0", "2", "4", "6"]);
});
