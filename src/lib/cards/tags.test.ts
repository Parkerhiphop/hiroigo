import { describe, expect, test } from "vitest";

import { jlptLevelFromTags, normalizeTag, tagError, visibleTags } from "@/lib/cards/tags";

describe("jlptLevelFromTags", () => {
  test.each([
    [["anki", "單字書::N1"], 1],
    [["藍寶書日語文法::藍寶書文法N2"], 2],
    [["單字書::N3", "藍寶書文法N2"], 2],
    [["面試"], null],
    [["N10"], null],
    [[], null],
  ])("%j → %s", (tags, level) => {
    expect(jlptLevelFromTags(tags)).toBe(level);
  });
});

describe("normalizeTag and tagError", () => {
  test("trims and applies NFKC", () => {
    expect(normalizeTag("  ｍｅｎｓｅｔｓｕ　")).toBe("mensetsu");
    expect(normalizeTag(" 面試 ")).toBe("面試");
  });

  test("rejects empty and long tags", () => {
    expect(tagError("   ")).toBe("標籤不能是空的。");
    expect(tagError("長".repeat(41))).toBe("標籤最多 40 字。");
    expect(tagError("長".repeat(40))).toBeNull();
  });
});

describe("visibleTags", () => {
  test("hides anki and deck-name tags", () => {
    expect(visibleTags(["anki", "單字書::N1", "面試", "商業"])).toEqual(["面試", "商業"]);
    expect(visibleTags(["單字書", "面試"], ["單字書"])).toEqual(["面試"]);
  });
});
