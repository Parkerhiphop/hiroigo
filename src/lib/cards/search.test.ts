import { expect, test } from "vitest";

import {
  cardSearchFilter,
  cardSearchHref,
  normalizeCardSearch,
  parseCardSearch,
} from "@/lib/cards/search";

test("normalizes case and widths, including voiced kana, without converting scripts", () => {
  expect(normalizeCardSearch("  ＡbＣ　ｶﾞ  ")).toBe("abc ガ");
  expect(normalizeCardSearch("あア")).toBe("あア");
});

test("builds ILIKE filters for the raw and normalized text across card fields", () => {
  const clauses = cardSearchFilter(" ＡbＣ　ｶﾞ ").split(",");
  expect(clauses).toHaveLength(10);
  for (const field of ["lemma", "pattern", "text", "reading", "meaning_zh"]) {
    expect(clauses).toContain(`${field}.ilike."%ＡbＣ　ｶﾞ%"`);
    expect(clauses).toContain(`${field}.ilike."%abc ガ%"`);
  }
  expect(cardSearchFilter("都合").split(",")).toHaveLength(5);
  expect(cardSearchFilter("　")).toBe("");
});

test("quotes reserved PostgREST characters and escapes SQL wildcards", () => {
  const filter = cardSearchFilter("A(1,2)%_");
  expect(filter).toContain(String.raw`lemma.ilike."%A(1,2)\\%\\_%"`);
  expect(filter).toContain(String.raw`meaning_zh.ilike."%a(1,2)\\%\\_%"`);
  expect(cardSearchFilter(String.raw`a\"b`)).toContain(
    String.raw`lemma.ilike."%a\\\\\"b%"`,
  );
  expect(cardSearchFilter("a*b")).toContain(String.raw`lemma.imatch."a\\*b"`);
});

test("parses the first values, keeps the original query, and validates filters", () => {
  expect(
    parseCardSearch({
      q: [" Ａ ", "B"],
      type: "grammar",
      source: "anki:単語帳",
      page: "2",
    }),
  ).toEqual({
    q: "Ａ",
    type: "grammar",
    source: "anki:単語帳",
    tag: null,
    level: null,
    page: 2,
    mode: null,
  });
  expect(parseCardSearch({ type: "unknown", source: "unknown", page: "1e3" })).toEqual({
    q: "",
    type: null,
    source: null,
    tag: null,
    level: null,
    page: 1,
    mode: null,
  });
  expect(parseCardSearch({ source: "manual", page: ["0", "2"] }).page).toBe(1);
});

test("parses and links the tag and JLPT level filters", () => {
  const search = parseCardSearch({ tag: " 面試 ", level: "2" });
  expect(search.tag).toBe("面試");
  expect(search.level).toBe(2);
  expect(cardSearchHref(search)).toBe(
    `/cards?${new URLSearchParams({ tag: "面試", level: "2" })}`,
  );
  expect(parseCardSearch({ tag: "長".repeat(41), level: "6" })).toMatchObject({
    tag: null,
    level: null,
  });
});

test("retains quick sort when changing the library filters", () => {
  const search = parseCardSearch({
    mode: ["triage", "other"],
    q: "語",
    source: "manual",
  });
  expect(search.mode).toBe("triage");
  expect(cardSearchHref({ ...search, level: 1, type: "vocab" })).toBe(
    "/cards?q=%E8%AA%9E&type=vocab&source=manual&level=1&mode=triage",
  );
  expect(parseCardSearch({ mode: "other" }).mode).toBeNull();
});
