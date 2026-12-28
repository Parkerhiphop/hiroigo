import { expect, test } from "vitest";

import { tagChips, tagInputMatches, tagToggle } from "./tag-bar";

const cards = [
  { id: "a", tags: ["共同", "面試"] },
  { id: "b", tags: ["共同"] },
  { id: "c", tags: ["共同"] },
];

test("orders applied and partial tags before four recent tags", () => {
  expect(
    tagChips(cards, ["剛用", "就活", "新聞", "旅行", "料理"]).map(({ tag, pressed }) => [
      tag,
      pressed,
    ]),
  ).toEqual([
    ["共同", true],
    ["面試", "mixed"],
    ["剛用", false],
    ["就活", false],
    ["新聞", false],
    ["旅行", false],
  ]);
  expect(tagChips(cards, ["剛用", "就活"], 3).map(({ tag }) => tag)).toEqual([
    "共同",
    "面試",
    "剛用",
  ]);
  expect(tagChips([], ["面試"], 3)).toEqual([{ tag: "面試", pressed: false, count: 0 }]);
});

test("normalizes input, limits matches and offers creation only without an exact match", () => {
  expect(tagInputMatches("　Ａ ", ["A", "AB", "AC", "AD", "AE", "AF", "AG"])).toEqual({
    tag: "A",
    matches: ["A", "AB", "AC", "AD", "AE", "AF"],
    canCreate: false,
  });
  expect(tagInputMatches("會議", ["會議室"])).toEqual({
    tag: "會議",
    matches: ["會議室"],
    canCreate: true,
  });
});

test("a mixed tag changes only the cards missing it, including for undo", () => {
  expect(tagToggle(cards, "面試")).toEqual({ tag: "面試", add: true, ids: ["b", "c"] });
  expect(tagToggle(cards, "共同")).toEqual({
    tag: "共同",
    add: false,
    ids: ["a", "b", "c"],
  });
});
