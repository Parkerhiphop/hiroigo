/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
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
    for (const label of [
      "首頁",
      "解析",
      "卡片",
      "朗讀",
      "助手",
      "對話",
      "複習",
      "就活",
    ]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
    expect(screen.getByRole("link", { name: "複習" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });
});
