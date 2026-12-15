import { describe, expect, test } from "vitest";

import {
  buildFocusQueue,
  buildStudyQueue,
  heldNewCards,
  introducedNewCards,
  isDueToday,
  nextReadyCard,
  remainingNewCards,
  type QueueItem,
} from "@/lib/review/queue";
import { selectAll } from "@/lib/supabase/select-all";
import { startOfNextAppDay } from "@/lib/time";

const NOW = new Date("2026-12-03T03:00:00.000Z");

function item(partial: Partial<QueueItem> & Pick<QueueItem, "id">): QueueItem {
  return {
    due: null,
    state: null,
    lookupCount: 0,
    lastLookedUpAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

describe("Tokyo due boundary", () => {
  test("includes a review card due today and excludes one due at the next midnight", () => {
    const next = startOfNextAppDay(NOW);
    expect(
      isDueToday({ state: 2, due: new Date(next.getTime() - 1).toISOString() }, NOW),
    ).toBe(true);
    expect(isDueToday({ state: 2, due: next.toISOString() }, NOW)).toBe(false);
    expect(
      isDueToday({ state: 2, due: new Date(next.getTime() + 60_000).toISOString() }, NOW),
    ).toBe(false);
    expect(isDueToday({ state: 2, due: "2026-12-01T00:00:00.000Z" }, NOW)).toBe(true);
  });

  test("includes a learning card only once its step is due", () => {
    expect(isDueToday({ state: 1, due: NOW.toISOString() }, NOW)).toBe(true);
    expect(
      isDueToday({ state: 1, due: new Date(NOW.getTime() + 1).toISOString() }, NOW),
    ).toBe(false);
    expect(
      isDueToday({ state: 3, due: new Date(NOW.getTime() - 1).toISOString() }, NOW),
    ).toBe(true);
  });

  test("counts new cards introduced since Tokyo midnight", () => {
    const logs = [
      { stateBefore: 0, reviewedAt: "2026-12-02T14:59:00.000Z" },
      { stateBefore: 0, reviewedAt: "2026-12-02T15:00:00.000Z" },
      { stateBefore: 0, reviewedAt: "2026-12-03T10:00:00.000Z" },
      { stateBefore: 1, reviewedAt: "2026-12-03T10:05:00.000Z" },
      { stateBefore: 0, reviewedAt: "2026-12-03T15:00:00.000Z" },
    ];
    expect(introducedNewCards(logs, NOW)).toBe(2);
  });
});

describe("buildStudyQueue", () => {
  test("includes a due card after the first page of new cards", async () => {
    const due = item({ id: "due", state: 2, due: NOW.toISOString() });
    const rows = [
      ...Array.from({ length: 1000 }, (_, index) => item({ id: String(index) })),
      due,
    ];
    const source = {
      order: () => source,
      range: async (from: number, to: number) => ({
        data: rows.slice(from, to + 1),
        error: null,
      }),
    };
    const { data, error } = await selectAll(source, [{ column: "id" }]);
    if (error) throw error;

    expect(
      buildStudyQueue({ items: data, now: NOW, newPerDay: 0, introducedToday: 0 }),
    ).toEqual([due]);
  });

  test("orders an earlier Tokyo day ahead of a heavier card due later", () => {
    const overdue = item({
      id: "overdue",
      state: 2,
      due: "2026-12-02T00:00:00.000Z",
      lookupCount: 0,
    });
    const heavy = item({
      id: "heavy",
      state: 2,
      due: "2026-12-03T12:00:00.000Z",
      lookupCount: 100,
      lastLookedUpAt: "2026-12-03T00:00:00.000Z",
    });
    const queue = buildStudyQueue({
      items: [heavy, overdue],
      now: NOW,
      newPerDay: 10,
      introducedToday: 0,
    });
    expect(queue.map((card) => card.id)).toEqual(["overdue", "heavy"]);
    expect(queue.map((card) => card.due)).toEqual([overdue.due, heavy.due]);
  });

  test("breaks same-day ties by lookup count, then recency, without moving due", () => {
    const early = item({
      id: "early",
      state: 2,
      due: "2026-12-03T01:00:00.000Z",
      lookupCount: 1,
      lastLookedUpAt: "2026-12-01T00:00:00.000Z",
    });
    const laterHeavy = item({
      id: "later",
      state: 2,
      due: "2026-12-03T10:00:00.000Z",
      lookupCount: 5,
      lastLookedUpAt: "2026-12-02T00:00:00.000Z",
    });
    const sameCountNewer = item({
      id: "newer",
      state: 2,
      due: "2026-12-03T08:00:00.000Z",
      lookupCount: 5,
      lastLookedUpAt: "2026-12-03T00:00:00.000Z",
    });
    const queue = buildStudyQueue({
      items: [early, laterHeavy, sameCountNewer],
      now: NOW,
      newPerDay: 0,
      introducedToday: 0,
    });
    expect(queue.map((card) => card.id)).toEqual(["newer", "later", "early"]);
    expect(queue.map((card) => card.due)).toEqual([
      sameCountNewer.due,
      laterHeavy.due,
      early.due,
    ]);
  });

  test("limits new cards to the remaining daily quota unless extra is requested", () => {
    const fresh = ["a", "b", "c"].map((id, index) =>
      item({ id, createdAt: `2026-12-0${index + 1}T00:00:00.000Z` }),
    );
    const automatic = buildStudyQueue({
      items: fresh,
      now: NOW,
      newPerDay: 10,
      introducedToday: 9,
    });
    expect(automatic.map((card) => card.id)).toEqual(["a"]);
    const asked = buildStudyQueue({
      items: fresh,
      now: NOW,
      newPerDay: 10,
      introducedToday: 9,
      extraNew: 5,
    });
    expect(asked.map((card) => card.id)).toEqual(["a", "b", "c"]);
    expect(heldNewCards(fresh, automatic).map((card) => card.id)).toEqual(["b", "c"]);
  });

  test("leaves a future learning step out of today's queue", () => {
    const waiting = item({
      id: "wait",
      state: 1,
      due: new Date(NOW.getTime() + 60_000).toISOString(),
    });
    expect(
      buildStudyQueue({ items: [waiting], now: NOW, newPerDay: 10, introducedToday: 0 }),
    ).toEqual([]);
  });
});

describe("nextReadyCard", () => {
  const later = { due: new Date(NOW.getTime() + 120_000).toISOString() };
  const sooner = { due: new Date(NOW.getTime() + 60_000).toISOString() };
  const ready = { due: NOW.toISOString() };
  const overdue = { due: new Date(NOW.getTime() - 1).toISOString() };

  test("takes the first ready card in queue order even when another is overdue", () => {
    expect(nextReadyCard([later, ready, overdue], NOW)).toEqual({
      item: ready,
      index: 1,
    });
  });

  test("waits for the earliest due card", () => {
    expect(nextReadyCard([later, sooner], NOW)).toEqual({ waitMs: 60_000 });
  });

  test("treats a new card as ready", () => {
    const fresh = { due: null };
    expect(nextReadyCard([later, fresh, ready], NOW)).toEqual({ item: fresh, index: 1 });
  });

  test("returns null when the queue is empty", () => {
    expect(nextReadyCard([], NOW)).toBeNull();
  });
});

test("remaining new cards are limited by both available cards and today's quota", () => {
  expect(remainingNewCards(30, 10, 3)).toBe(7);
  expect(remainingNewCards(2, 10, 3)).toBe(2);
  expect(remainingNewCards(30, 10, 12)).toBe(0);
  expect(remainingNewCards(0, 10, 0)).toBe(0);
});

test("builds a 10,000-card queue with 2,000 review states quickly", () => {
  const now = new Date("2026-12-14T03:00:00Z");
  const items: QueueItem[] = Array.from({ length: 10_000 }, (_, i) => ({
    id: `c${String(i).padStart(5, "0")}`,
    due:
      i < 2000
        ? new Date(
            now.getTime() + (i < 60 ? -3_600_000 : (i % 60) * 86_400_000),
          ).toISOString()
        : null,
    state: i < 2000 ? 2 : null,
    lookupCount: i % 7,
    lastLookedUpAt: null,
    createdAt: new Date(now.getTime() - i * 60_000).toISOString(),
  }));
  const started = performance.now();
  const queue = buildStudyQueue({ items, now, newPerDay: 10, introducedToday: 0 });
  const held = heldNewCards(items, queue);
  expect(performance.now() - started).toBeLessThan(60);
  // 60 overdue cards, 33 due later today (i % 60 === 0), and 10 new cards.
  expect(queue).toHaveLength(103);
  expect(held).toHaveLength(7990);
});

describe("focused review queue", () => {
  const items = [
    item({ id: "later", state: 2, due: "2026-12-20T00:00:00.000Z" }),
    item({ id: "due", state: 2, due: "2026-12-02T00:00:00.000Z" }),
    item({ id: "new-a", createdAt: "2026-11-01T00:00:00.000Z" }),
    item({ id: "new-b", createdAt: "2026-11-02T00:00:00.000Z" }),
    item({ id: "soon", state: 2, due: "2026-12-10T00:00:00.000Z" }),
  ];

  test("due scope: due cards and every new card, without the daily new limit", () => {
    expect(
      buildFocusQueue({ items, now: NOW, scope: "due" }).map(({ id }) => id),
    ).toEqual(["due", "new-a", "new-b"]);
  });

  test("all scope: every card once, most overdue first, then new cards", () => {
    expect(
      buildFocusQueue({ items, now: NOW, scope: "all" }).map(({ id }) => id),
    ).toEqual(["due", "soon", "later", "new-a", "new-b"]);
  });
});
