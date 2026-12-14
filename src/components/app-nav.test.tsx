/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { AppNav } from "@/components/app-nav";

afterEach(() => {
  cleanup();
});

describe("AppNav", () => {
  test("renders the tabs and marks the active one", () => {
    render(<AppNav pathname="/review" orientation="horizontal" />);
    const nav = screen.getByRole("navigation", { name: "主要導覽" });
    expect(nav).toBeTruthy();
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["輸入", "複習", "跟讀", "卡片", "就活"]);
    expect(screen.getByRole("link", { name: "複習" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });
});
