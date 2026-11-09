import { describe, expect, test } from "vitest";

import { APP_NAV, isNavItemActive } from "@/lib/navigation";

describe("APP_NAV", () => {
  test("lists the shell destinations, in order", () => {
    expect(APP_NAV.map((item) => [item.href, item.label])).toEqual([
      ["/", "首頁"],
      ["/analyze", "解析"],
      ["/cards", "卡片"],
      ["/read", "朗讀"],
      ["/assistant", "助手"],
      ["/conversation", "對話"],
      ["/review", "複習"],
      ["/interview", "就活"],
    ]);
  });
});

describe("isNavItemActive", () => {
  test("matches the home tab only on the exact path", () => {
    expect(isNavItemActive("/", "/")).toBe(true);
    expect(isNavItemActive("/assistant", "/")).toBe(false);
  });

  test("matches a section and its nested paths", () => {
    expect(isNavItemActive("/review", "/review")).toBe(true);
    expect(isNavItemActive("/review/today", "/review")).toBe(true);
    expect(isNavItemActive("/reviewing", "/review")).toBe(false);
  });
});
