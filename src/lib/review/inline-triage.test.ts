import { expect, test, vi } from "vitest";

import {
  createTriageEntries,
  nextUnrated,
  planTriage,
  settleTriage,
  triageCounts,
  visibleRating,
  type TriageEntry,
} from "./inline-triage";

const first = {
  logId: "first",
  reviewedAt: "2026-12-28T00:00:00.000Z",
  rating: 4,
} as const;
const second = { ...first, logId: "second", rating: 1 } as const;
const empty: TriageEntry = { confirmed: null, pending: [], error: null };

test("changes via undo then rate, and cancels via undo only", () => {
  const rated = planTriage("card", empty, first);
  expect(triageCounts([rated.entry])).toEqual({ 1: 0, 2: 0, 4: 1 });
  const changed = planTriage("card", rated.entry, second);
  expect(changed.operations).toEqual([
    { kind: "undo", cardId: "card", logId: "first" },
    { kind: "rate", cardId: "card", ...second },
  ]);
  expect(triageCounts([changed.entry])).toEqual({ 1: 1, 2: 0, 4: 0 });
  const cancelled = planTriage("card", changed.entry, second);
  expect(cancelled.operations).toEqual([
    { kind: "undo", cardId: "card", logId: "second" },
  ]);
  expect(triageCounts([cancelled.entry])).toEqual({ 1: 0, 2: 0, 4: 0 });
});

test("reconciles failed ratings with subsequent undo and change", () => {
  const rated = planTriage("card", empty, first);
  const changed = planTriage("card", rated.entry, second);
  const failed = settleTriage(changed.entry, rated.operations[0], "already reviewed");
  expect(visibleRating(failed)?.rating).toBe(1);
  const undone = settleTriage(failed, changed.operations[0], null);
  expect(undone.error).toBe("already reviewed");
  const rejected = settleTriage(undone, changed.operations[1], "already reviewed");
  expect(visibleRating(rejected)).toBeNull();
  expect(triageCounts([rejected])).toEqual({ 1: 0, 2: 0, 4: 0 });

  const cancelled = planTriage("card", rated.entry, first);
  const failedBeforeUndo = settleTriage(cancelled.entry, rated.operations[0], "missing");
  expect(settleTriage(failedBeforeUndo, cancelled.operations[0], null)).toEqual({
    ...empty,
    error: "missing",
  });
});

test("moves forward past rated cards, without moving on an edit or wrapping", () => {
  const cards = ["a", "b", "c", "d"].map((id) => ({ id }));
  expect(nextUnrated(cards, "b", (id) => id === "c", false)).toBe("d");
  expect(nextUnrated(cards, "b", () => false, true)).toBeNull();
  expect(nextUnrated(cards, "d", () => false, false)).toBeNull();
});

test("retains pending and saved answers for a new subscriber", () => {
  const entries = createTriageEntries();
  const oldView = vi.fn();
  const unsubscribe = entries.subscribe(oldView);
  const [initial] = entries.rate("card", first);
  expect(oldView).toHaveBeenCalledOnce();
  expect(visibleRating(entries.getSnapshot().get("card")!)).toEqual(initial);
  unsubscribe();

  const beforeSettlement = entries.getSnapshot();
  entries.settle(initial, null);
  expect(oldView).toHaveBeenCalledOnce();
  expect(beforeSettlement.get("card")?.pending).toEqual([initial]);

  const reopenedView = vi.fn();
  entries.subscribe(reopenedView);
  expect(visibleRating(entries.getSnapshot().get("card")!)?.rating).toBe(4);
  const change = entries.rate("card", second);
  expect(change.map(({ kind, logId }) => [kind, logId])).toEqual([
    ["undo", first.logId],
    ["rate", second.logId],
  ]);
  expect(triageCounts(entries.getSnapshot().values())).toEqual({ 1: 1, 2: 0, 4: 0 });
  expect(reopenedView).toHaveBeenCalledOnce();
});

test("publishes permanent failures to the current subscriber and keeps them reverted", () => {
  const entries = createTriageEntries();
  const oldView = vi.fn();
  const unsubscribe = entries.subscribe(oldView);
  const [initial] = entries.rate("card", first);
  unsubscribe();

  const reopenedView = vi.fn();
  const close = entries.subscribe(reopenedView);
  expect(visibleRating(entries.getSnapshot().get("card")!)?.rating).toBe(4);
  entries.settle(initial, "already reviewed");
  expect(reopenedView).toHaveBeenCalledOnce();
  expect(oldView).toHaveBeenCalledOnce();
  close();

  const failed = entries.getSnapshot().get("card")!;
  expect(failed.error).toBe("already reviewed");
  expect(visibleRating(failed)).toBeNull();
  expect(triageCounts(entries.getSnapshot().values())).toEqual({ 1: 0, 2: 0, 4: 0 });
});
