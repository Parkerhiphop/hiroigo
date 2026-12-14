import { describe, expect, test } from "vitest";

import { APP_NAV, isNavItemActive } from "@/lib/navigation";

describe("APP_NAV", () => {
  test("lists the shell destinations, in order", () => {
    expect(APP_NAV.map((item) => [item.href, item.label])).toEqual([
      ["/", "輸入"],
      ["/review", "複習"],
      ["/shadowing", "跟讀"],
      ["/cards", "卡片"],
      ["/shukatsu", "就活"],
    ]);
  });
});

describe("isNavItemActive", () => {
  test("matches the input tab only on the exact path", () => {
    expect(isNavItemActive("/", "/")).toBe(true);
    expect(isNavItemActive("/assistant", "/")).toBe(false);
  });

  test.each([
    ["/cards/8ea29c2e-e8c0-452c-b4b4-c7a7070c78b2", "卡片"],
    ["/cards/imports", "卡片"],
    ["/shadowing", "跟讀"],
  ])("matches %s to %s", (path, label) => {
    expect(
      APP_NAV.filter(({ href }) => isNavItemActive(path, href)).map((item) => item.label),
    ).toEqual([label]);
  });

  test("matches a section and its nested paths", () => {
    expect(isNavItemActive("/review", "/review")).toBe(true);
    expect(isNavItemActive("/review/today", "/review")).toBe(true);
    expect(isNavItemActive("/reviewing", "/review")).toBe(false);
  });
});
