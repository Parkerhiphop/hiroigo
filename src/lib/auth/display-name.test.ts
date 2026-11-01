import { describe, expect, test } from "vitest";

import { parseDisplayName } from "@/lib/auth/display-name";

describe("parseDisplayName", () => {
  test("trims and collapses whitespace", () => {
    expect(parseDisplayName("  Parker   Chang  ")).toEqual({
      ok: true,
      value: "Parker Chang",
    });
  });

  test("treats a blank name as cleared", () => {
    expect(parseDisplayName("   ")).toEqual({ ok: true, value: null });
  });

  test("counts characters, not UTF-16 units, and rejects more than 80", () => {
    expect(parseDisplayName("日".repeat(80))).toEqual({
      ok: true,
      value: "日".repeat(80),
    });
    expect(parseDisplayName("日".repeat(81))).toEqual({ ok: false, error: "too_long" });
  });
});
