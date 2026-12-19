import { expect, test } from "vitest";
import { dedupeKeyForCard } from "@/lib/cards/dedupe";
import { savedLookupMatcher } from "./saved";

const cards = [
  { id: "a", type: "vocab" as const, lemma: "諦める", reading: "あきらめる" },
  { id: "b", type: "vocab" as const, lemma: "生", reading: "なま" },
  { id: "c", type: "vocab" as const, lemma: "生", reading: "せい" },
  { id: "d", type: "grammar" as const, pattern: "〜わけにはいかない" },
].map((card) => ({ ...card, dedupe_key: dedupeKeyForCard(card) }));
const match = savedLookupMatcher(cards);
const lookup = (
  lemma_key: string,
  reading_key: string,
  kind = "vocab",
  card_id: string | null = null,
) => ({ lemma_key, reading_key, kind, card_id });

test("matches explicit card IDs, normalized vocab keys, and grammar keys", () => {
  expect(match(lookup("別", "", "vocab", "a"))).toEqual(["a"]);
  expect(match(lookup("諦める", "アキラメル"))).toEqual(["a"]);
  expect(match(lookup("生", "なま"))).toEqual(["b"]);
  expect(match(lookup("生", " ナ マ "))).toEqual(["b"]);
  expect(match(lookup("生", "いき"))).toEqual([]);
  expect(match(lookup("~わけにもいかない", "", "grammar"))).toEqual(["d"]);
});

test("empty reading matches every normalized vocab lemma and inputs never match", () => {
  expect(match(lookup(" 生 ", ""))).toEqual(["b", "c"]);
  expect(match(lookup("生", ":input:", "vocab", "b"))).toEqual([]);
  expect(match(lookup("生", ":input-source:", "vocab", "b"))).toEqual([]);
});

test("dedupe keys must belong to the right card type", () => {
  const match = savedLookupMatcher([
    {
      id: "sentence",
      type: "sentence",
      dedupe_key: dedupeKeyForCard({ type: "vocab", lemma: "生", reading: "なま" }),
    },
  ]);
  expect(match(lookup("生", "なま"))).toEqual([]);
});
