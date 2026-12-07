import { describe, expect, test } from "vitest";

import type { FsrsSnapshot } from "@/lib/fsrs/schedule";
import { recomputeReviewState, type ReviewLogSnapshot } from "@/lib/review/recompute";

function log(
  partial: Partial<ReviewLogSnapshot> & Pick<ReviewLogSnapshot, "id" | "reviewedAt">,
): ReviewLogSnapshot {
  return {
    dueAfter: partial.reviewedAt,
    stabilityAfter: 1,
    difficultyAfter: 5,
    elapsedDays: 0,
    scheduledDays: 1,
    reps: 1,
    lapses: 0,
    learningSteps: 0,
    stateAfter: 2,
    ...partial,
  };
}

function state(lastReview: string, reps: number): FsrsSnapshot {
  return {
    due: lastReview,
    stability: 3,
    difficulty: 4,
    elapsedDays: 1,
    scheduledDays: 4,
    reps,
    lapses: 0,
    learningSteps: 0,
    state: 2,
    lastReview,
  };
}

describe("recomputeReviewState", () => {
  test("uses the newest reviewed_at when a batch arrives out of order", () => {
    const older = log({
      id: "older",
      reviewedAt: "2026-12-03T01:00:00.000Z",
      reps: 4,
      stabilityAfter: 2,
      dueAfter: "2026-12-04T01:00:00.000Z",
    });
    const newer = log({
      id: "newer",
      reviewedAt: "2026-12-03T02:00:00.000Z",
      reps: 2,
      stabilityAfter: 9,
      difficultyAfter: 1,
      dueAfter: "2026-12-20T02:00:00.000Z",
    });
    const result = recomputeReviewState(state("2026-12-01T00:00:00.000Z", 3), [
      newer,
      older,
    ]);
    expect(result.changed).toBe(true);
    expect(result.snapshot?.lastReview).toBe(newer.reviewedAt);
    expect(result.snapshot?.reps).toBe(2);
    expect(result.snapshot?.stability).toBe(9);
    expect(result.snapshot?.due).toBe(newer.dueAfter);
  });

  test("a resent id does not apply twice or increase reps", () => {
    const entry = log({
      id: "same",
      reviewedAt: "2026-12-03T02:00:00.000Z",
      reps: 6,
    });
    const existing = state(entry.reviewedAt, 6);
    const result = recomputeReviewState(existing, [entry, { ...entry }]);
    expect(result.changed).toBe(false);
    expect(result.snapshot).toEqual(existing);
    expect(result.snapshot?.reps).toBe(6);
  });

  test("ignores a log that is not newer than the stored review", () => {
    const existing = state("2026-12-03T05:00:00.000Z", 8);
    const lateArrival = log({
      id: "late",
      reviewedAt: "2026-12-03T04:00:00.000Z",
      reps: 1,
      stabilityAfter: 99,
    });
    const result = recomputeReviewState(existing, [lateArrival]);
    expect(result.changed).toBe(false);
    expect(result.snapshot).toEqual(existing);
  });
});
