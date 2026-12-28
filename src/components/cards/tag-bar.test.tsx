/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { TagBar } from "./tag-bar";
import { TagProvider } from "./tag-provider";
import { applyCardTags } from "@/lib/cards/tag-actions";

vi.mock("@/lib/cards/tag-actions", () => ({
  applyCardTags: vi.fn(),
  listTagOptions: vi.fn(),
}));
const apply = vi.mocked(applyCardTags);
const ok = { ok: true, count: 1 } as const;

beforeEach(() => apply.mockReset().mockResolvedValue(ok));
afterEach(cleanup);

function setup() {
  const save = vi.fn((event) => event.preventDefault());
  render(
    <form onSubmit={save}>
      <TagProvider options={["就活", "面試"]}>
        <TagBar cards={[{ id: "a", tags: [] }]} />
      </TagProvider>
    </form>,
  );
  return { input: screen.getByRole("textbox", { name: "其他標籤" }), save };
}

test("one tap adds and a rapid second tap removes the same tag", async () => {
  let finish!: (value: typeof ok) => void;
  apply.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  setup();
  fireEvent.click(screen.getByRole("button", { name: "就活" }));
  fireEvent.click(screen.getByRole("button", { name: "移除標籤：就活" }));
  expect(screen.getByRole("button", { name: "就活" }).getAttribute("aria-pressed")).toBe(
    "false",
  );
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
  await act(async () => finish(ok));
  expect(apply).toHaveBeenNthCalledWith(2, { cardIds: ["a"], remove: ["就活"] });
});

test("a late failure rolls back only its tag, including a thrown action", async () => {
  let reject!: (error: Error) => void;
  apply.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  setup();
  fireEvent.click(screen.getByRole("button", { name: "就活" }));
  fireEvent.click(screen.getByRole("button", { name: "面試" }));
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
  await act(async () => reject(new Error("offline")));
  expect(screen.getByRole("button", { name: "就活" }).getAttribute("aria-pressed")).toBe(
    "false",
  );
  expect(
    screen.getByRole("button", { name: "移除標籤：面試" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByRole("alert").textContent).toContain("沒有存到");
});

test("Enter respects both IME guards and keeps an already applied tag", async () => {
  const { input, save } = setup();
  input.focus();
  fireEvent.change(input, { target: { value: "會議" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  expect(apply).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: "會議" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(apply).toHaveBeenCalledTimes(1);
  expect(input).toHaveProperty("value", "");
  expect(document.activeElement).toBe(input);
  expect(save).not.toHaveBeenCalled();
});

test("rolls back a rejected twenty-first tag and shows the server error", async () => {
  apply.mockResolvedValueOnce({ ok: false, message: "一張卡最多 20 個標籤。" });
  setup();
  fireEvent.click(screen.getByRole("button", { name: "就活" }));
  expect(screen.getByRole("button", { name: "移除標籤：就活" })).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toBe("一張卡最多 20 個標籤。");
  expect(screen.getByRole("button", { name: "就活" })).toBeTruthy();
});
