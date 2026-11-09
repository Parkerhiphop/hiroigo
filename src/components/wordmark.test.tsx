/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { Wordmark } from "@/components/wordmark";

afterEach(() => {
  cleanup();
});

describe("Wordmark", () => {
  test("links home under the name 拾い語", () => {
    render(<Wordmark />);
    const link = screen.getByRole("link", { name: "拾い語" });
    expect(link.getAttribute("href")).toBe("/");
  });
});
