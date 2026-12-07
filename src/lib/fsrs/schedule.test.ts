import { describe, expect, test } from "vitest";

import {
  FSRS_VERSION,
  formatInterval,
  previewSchedules,
  scheduleRating,
} from "@/lib/fsrs/schedule";

const NOW = new Date("2026-12-03T03:00:00.000Z");

describe("scheduleRating", () => {
  test("pins ts-fsrs 5.4.2 FSRS-6 with fuzz off", () => {
    expect(FSRS_VERSION).toBe("ts-fsrs@5.4.2/FSRS-6");
    const again = scheduleRating(null, NOW, 1);
    const good = scheduleRating(null, NOW, 3);
    const easy = scheduleRating(null, NOW, 4);

    expect(again.after.state).toBe(1);
    expect(again.after.due).toBe("2026-12-03T03:01:00.000Z");
    expect(again.after.reps).toBe(1);
    expect(again.after.stability).toBeCloseTo(0.212, 3);
    expect(again.before.state).toBe(0);

    expect(good.after.state).toBe(1);
    expect(good.after.due).toBe("2026-12-03T03:10:00.000Z");
    expect(good.after.learningSteps).toBe(1);
    expect(good.after.stability).toBeCloseTo(2.3065, 3);

    expect(easy.after.state).toBe(2);
    expect(easy.after.scheduledDays).toBe(8);
    expect(easy.after.due).toBe("2026-12-11T03:00:00.000Z");
    expect(easy.after.difficulty).toBe(1);
  });

  test("repeats the same card and instant without fuzz", () => {
    const first = scheduleRating(null, NOW, 3);
    const second = scheduleRating(null, NOW, 3);
    expect(second).toEqual(first);
    const again = scheduleRating(first.after, new Date(first.after.due), 3);
    expect(scheduleRating(first.after, new Date(first.after.due), 3)).toEqual(again);
  });

  test("does not take lookup weight, so due and memory state stay put", () => {
    const rated = scheduleRating(null, NOW, 4);
    expect(Object.keys(rated.after).sort()).toEqual(
      [
        "difficulty",
        "due",
        "elapsedDays",
        "lapses",
        "lastReview",
        "learningSteps",
        "reps",
        "scheduledDays",
        "stability",
        "state",
      ].sort(),
    );
    const preview = previewSchedules(null, NOW);
    expect(preview[1].after.due).not.toBe(preview[4].after.due);
    expect(preview[4].after.stability).toBe(rated.after.stability);
  });

  test("formats the preview interval", () => {
    expect(formatInterval(new Date(NOW.getTime() + 30_000), NOW)).toBe("<1 分");
    expect(formatInterval(new Date(NOW.getTime() + 60_000), NOW)).toBe("1 分");
    expect(formatInterval(new Date(NOW.getTime() + 10 * 60_000), NOW)).toBe("10 分");
    expect(formatInterval(new Date(NOW.getTime() + 8 * 86_400_000), NOW)).toBe("8 天");
  });
});
