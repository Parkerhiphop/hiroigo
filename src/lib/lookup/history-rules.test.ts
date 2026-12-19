import { describe, expect, test } from "vitest";

import {
  buildHistoryCursorCondition,
  classifyLookup,
  formatHistoryDay,
  formatHistoryTime,
  historyRowHref,
  parseHistoryKind,
} from "./history-rules";

describe("history calendar", () => {
  const now = new Date("2026-12-17T15:00:00Z");

  test.each([
    ["2026-12-17T15:00:00Z", "今天"],
    ["2026-12-17T14:59:59Z", "昨天"],
    ["2026-12-14T02:00:00Z", "12/14（一）"],
    ["2025-12-14T02:00:00Z", "2025/12/14（日）"],
  ])("labels %s as %s", (iso, label) => {
    expect(formatHistoryDay(iso, now)).toBe(label);
  });

  test("yesterday can be in the previous year", () => {
    expect(
      formatHistoryDay("2026-12-31T14:59:00Z", new Date("2026-12-31T15:00:00Z")),
    ).toBe("昨天");
  });

  test.each([
    ["2026-12-16T14:59:00Z", "23:59"],
    ["2026-12-16T15:00:00Z", "00:00"],
    ["2026-12-16T00:05:00Z", "09:05"],
  ])("formats %s as %s", (iso, time) => {
    expect(formatHistoryTime(iso)).toBe(time);
  });
});

test("only accepts a recognized first kind", () => {
  for (const kind of ["input", "vocab", "grammar", "unsaved"] as const) {
    expect(parseHistoryKind(kind)).toBe(kind);
    expect(parseHistoryKind([kind, "unknown"])).toBe(kind);
  }
  for (const value of [undefined, "unknown", [], ["unknown", "vocab"]]) {
    expect(parseHistoryKind(value)).toBe("all");
  }
});

test.each([
  ["vocab", ":input:", "解析"],
  ["vocab", ":input-source:", "解析"],
  ["grammar", "", "文法"],
  ["grammar", ":input:", "解析"],
  ["vocab", "せいぶつ", "單字"],
])("classifies %s with reading %s as %s", (kind, reading_key, label) => {
  expect(classifyLookup({ kind, reading_key })).toBe(label);
});

test("cursor condition keeps timestamp precision and advances through tied IDs", () => {
  const lastLookedUpAt = "2026-12-16T15:00:00.123456+00:00";
  const id = "00000000-0000-4000-8000-000000000050";
  expect(buildHistoryCursorCondition({ lastLookedUpAt, id })).toBe(
    `last_looked_up_at.lt.${lastLookedUpAt},and(last_looked_up_at.eq.${lastLookedUpAt},id.gt.${id})`,
  );
});

test("links history rows to a single card, filtered library, or replay", () => {
  expect(historyRowHref("生", ["a"], "vocab")).toBe(
    "/cards/a?from=%2Fhistory%3Fkind%3Dvocab",
  );
  expect(historyRowHref("生", ["a"], "all")).toBe("/cards/a?from=%2Fhistory");
  expect(historyRowHref("生", ["a", "b"], "vocab")).toBe("/cards?q=%E7%94%9F&type=vocab");
  expect(historyRowHref("生", [], "vocab")).toBe("/?q=%E7%94%9F");
});
