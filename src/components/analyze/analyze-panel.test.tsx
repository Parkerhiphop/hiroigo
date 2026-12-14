/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AnalyzePanel } from "@/components/analyze/analyze-panel";
import { analyzeInput } from "@/lib/ai/actions";
import { openLookupCard, searchLookup, type LookupMatch } from "@/lib/lookup/actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock("@/lib/ai/actions", () => ({
  analyzeInput: vi.fn(),
  saveSuggestedCards: vi.fn(),
}));
vi.mock("@/lib/analyze/actions", () => ({ matchLocalSentence: vi.fn() }));
vi.mock("@/lib/lookup/actions", () => ({
  searchLookup: vi.fn(),
  openLookupCard: vi.fn(),
}));

const savedMatch: LookupMatch = {
  cardId: "saved-card",
  type: "vocab",
  headline: "諦める",
  reading: "あきらめる",
  meaning: "放棄",
  lookupCount: 0,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function renderLookup() {
  render(<AnalyzePanel />);
  const input = screen.getByRole("textbox", { name: "日文" });
  fireEvent.change(input, { target: { value: "あきら" } });
  return input;
}

async function finishDebounce() {
  await act(async () => vi.advanceTimersByTimeAsync(200));
}

test.each([{ isComposing: true }, { keyCode: 229 }])(
  "leaves IME Enter to the input method (%j)",
  async (imeEvent) => {
    vi.mocked(searchLookup).mockResolvedValue([]);
    const input = renderLookup();
    await finishDebounce();
    expect(screen.getByText("沒有符合的單字")).toBeTruthy();

    expect(fireEvent.keyDown(input, { key: "Enter", ...imeEvent })).toBe(true);
    expect(HTMLFormElement.prototype.requestSubmit).not.toHaveBeenCalled();
    expect(analyzeInput).not.toHaveBeenCalled();
  },
);

test("leaves IME arrow keys to the input method without moving the selection", async () => {
  vi.mocked(searchLookup).mockResolvedValue([savedMatch]);
  const input = renderLookup();
  await finishDebounce();

  for (const key of ["ArrowDown", "ArrowUp"]) {
    expect(fireEvent.keyDown(input, { key, isComposing: true })).toBe(true);
    expect(screen.getByRole("option", { selected: true }).textContent).toContain(
      "諦める",
    );
  }
});

test("ignores Enter during the debounce and while the lookup is in flight", async () => {
  const lookup = Promise.withResolvers<LookupMatch[]>();
  vi.mocked(searchLookup).mockReturnValue(lookup.promise);
  const input = renderLookup();

  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(searchLookup).not.toHaveBeenCalled();
  await finishDebounce();
  expect(searchLookup).toHaveBeenCalledWith("あきら");
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(HTMLFormElement.prototype.requestSubmit).not.toHaveBeenCalled();
  expect(analyzeInput).not.toHaveBeenCalled();
  expect(openLookupCard).not.toHaveBeenCalled();

  await act(async () => lookup.resolve([savedMatch]));
  expect(screen.getByRole("option", { selected: true }).textContent).toContain("諦める");
});

test("discards a late response for an older query", async () => {
  const older = Promise.withResolvers<LookupMatch[]>();
  vi.mocked(searchLookup).mockReturnValueOnce(older.promise).mockResolvedValueOnce([]);
  const input = renderLookup();
  await finishDebounce();

  fireEvent.change(input, { target: { value: "ぐだぐだ" } });
  await finishDebounce();
  expect(searchLookup).toHaveBeenLastCalledWith("ぐだぐだ");
  expect(screen.getByText("沒有符合的單字")).toBeTruthy();

  await act(async () => older.resolve([savedMatch]));
  expect(screen.queryByRole("option", { name: /諦める/ })).toBeNull();
  expect(screen.getByText("沒有符合的單字")).toBeTruthy();
});
