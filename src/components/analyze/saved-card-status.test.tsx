/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { SavedCardStatus } from "./saved-card-status";

afterEach(cleanup);

test.each([
  ["added", "✓ 已加入", "查看卡片"],
  ["existing", "已經有這張卡", "查看"],
] as const)("shows the %s status and card link", (state, message, link) => {
  render(<SavedCardStatus state={state} cardId="card-id" />);
  expect(screen.getByRole("status").textContent).toContain(message);
  expect(screen.getByRole("link", { name: link }).getAttribute("href")).toBe(
    "/cards/card-id?from=%2F",
  );
});
