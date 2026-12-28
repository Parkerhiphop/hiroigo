/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  applyCardTags,
  listTagOptions,
  readSavedCardTags,
} from "@/lib/cards/tag-actions";
import { InputCardTags, InputTagProvider, useInputTagRow } from "./input-card-tags";

vi.mock("@/lib/cards/tag-actions", () => ({
  readSavedCardTags: vi.fn(),
  listTagOptions: vi.fn(),
  applyCardTags: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listTagOptions).mockResolvedValue({
    ok: true,
    tags: [{ tag: "就活", cardCount: 1, dueCount: 0 }],
  });
  vi.mocked(applyCardTags).mockResolvedValue({ ok: true, count: 1 });
});
afterEach(cleanup);

function Row({
  id,
  title,
  duplicate = false,
}: {
  id: string;
  title: string;
  duplicate?: boolean;
}) {
  const { row, saved } = useInputTagRow();
  return (
    <section aria-label={title}>
      <button onClick={() => saved(id, duplicate)}>收藏</button>
      <InputCardTags row={row} cardId={id} title={title} />
    </section>
  );
}

test("defers tag options until rows mount and shares late options across bars", async () => {
  const options = Promise.withResolvers<Awaited<ReturnType<typeof listTagOptions>>>();
  vi.mocked(listTagOptions).mockReturnValue(options.promise);
  const { rerender } = render(
    <InputTagProvider enabled cardIds={[]}>
      <div />
    </InputTagProvider>,
  );
  await act(async () => {});
  expect(listTagOptions).not.toHaveBeenCalled();

  rerender(
    <InputTagProvider enabled cardIds={[]}>
      <Row id="a" title="認識" />
      <Row id="b" title="合わせる" />
    </InputTagProvider>,
  );
  const a = within(screen.getByRole("region", { name: "認識" }));
  const b = within(screen.getByRole("region", { name: "合わせる" }));
  expect(listTagOptions).toHaveBeenCalledTimes(1);
  fireEvent.click(a.getByRole("button", { name: "收藏" }));
  const input = a.getByRole("textbox", { name: "其他標籤" });
  await act(async () => {
    fireEvent.change(input, { target: { value: "會議" } });
    fireEvent.keyDown(input, { key: "Enter" });
  });
  await act(async () =>
    options.resolve({
      ok: true,
      tags: ["就活", "新聞"].map((tag) => ({ tag, cardCount: 1, dueCount: 0 })),
    }),
  );
  expect(
    within(a.getByRole("region", { name: "標籤" }))
      .getAllByRole("button")
      .map((button) => button.textContent),
  ).toEqual(["✓ 會議", "就活", "新聞"]);

  fireEvent.click(b.getByRole("button", { name: "收藏" }));
  expect(
    within(b.getByRole("region", { name: "標籤" }))
      .getAllByRole("button")
      .map((button) => button.textContent),
  ).toEqual(["會議", "就活", "新聞"]);
  expect(listTagOptions).toHaveBeenCalledTimes(1);
});

test("loads existing tags in one read and shares recent choices across rows", async () => {
  vi.mocked(readSavedCardTags).mockResolvedValue({
    ok: true,
    tags: { a: ["工作"], b: [] },
  });
  render(
    <InputTagProvider enabled cardIds={["a", "b", "a"]}>
      <Row id="a" title="認識" />
      <Row id="b" title="合わせる" />
    </InputTagProvider>,
  );
  const a = within(screen.getByRole("region", { name: "認識" }));
  const b = within(screen.getByRole("region", { name: "合わせる" }));
  expect(await a.findByText("工作")).toBeTruthy();
  expect(readSavedCardTags).toHaveBeenCalledExactlyOnceWith(["a", "b"]);
  fireEvent.click(a.getByRole("button", { name: "加標籤：認識" }));
  const input = a.getByRole("textbox", { name: "其他標籤" });
  await act(async () => {
    fireEvent.change(input, { target: { value: "會議" } });
    fireEvent.keyDown(input, { key: "Enter" });
  });
  const saveB = b.getByRole("button", { name: "收藏" });
  saveB.focus();
  fireEvent.click(saveB);
  expect(document.activeElement).toBe(saveB);
  expect(a.queryByRole("textbox")).toBeNull();
  expect(a.getByText("會議")).toBeTruthy();
  expect(
    within(b.getByRole("region", { name: "標籤" })).getAllByRole("button")[0].textContent,
  ).toBe("會議");
  expect(listTagOptions).toHaveBeenCalledTimes(1);
});

test("reads a duplicate after saving and leaves the row usable if the read throws", async () => {
  vi.mocked(readSavedCardTags)
    .mockResolvedValueOnce({ ok: true, tags: { a: ["面試"] } })
    .mockRejectedValueOnce(new Error("offline"));
  render(
    <InputTagProvider enabled cardIds={[]}>
      <Row id="a" title="認識" duplicate />
      <Row id="b" title="合わせる" duplicate />
    </InputTagProvider>,
  );
  expect(readSavedCardTags).not.toHaveBeenCalled();
  const a = within(screen.getByRole("region", { name: "認識" }));
  const b = within(screen.getByRole("region", { name: "合わせる" }));
  fireEvent.click(a.getByRole("button", { name: "收藏" }));
  expect(await a.findByRole("button", { name: "移除標籤：面試" })).toBeTruthy();
  fireEvent.click(b.getByRole("button", { name: "收藏" }));
  expect(await b.findByText("標籤沒有載入。")).toBeTruthy();
  fireEvent.click(b.getByRole("button", { name: "就活" }));
  expect(await b.findByRole("button", { name: "移除標籤：就活" })).toBeTruthy();
  expect(vi.mocked(readSavedCardTags).mock.calls).toEqual([[["a"]], [["b"]]]);
});
