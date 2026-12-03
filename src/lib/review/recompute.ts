import type { FsrsSnapshot } from "@/lib/fsrs/schedule";

export type ReviewLogSnapshot = {
  id: string;
  reviewedAt: string;
  dueAfter: string;
  stabilityAfter: number;
  difficultyAfter: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  learningSteps: number;
  stateAfter: number;
};

export type RecomputeResult = {
  snapshot: FsrsSnapshot | null;
  changed: boolean;
};

/**
 * Keep every log, but the card's current state is the snapshot on the
 * newest `reviewed_at`. A repeated id does not apply twice. A log that is
 * not newer than `lastReview` leaves the stored state alone.
 */
export function recomputeReviewState(
  existing: FsrsSnapshot | null,
  logs: readonly ReviewLogSnapshot[],
): RecomputeResult {
  const unique: ReviewLogSnapshot[] = [];
  const seen = new Set<string>();
  for (const log of logs) {
    if (seen.has(log.id)) continue;
    seen.add(log.id);
    unique.push(log);
  }
  if (unique.length === 0) return { snapshot: existing, changed: false };

  const latest = unique.reduce((best, log) =>
    log.reviewedAt > best.reviewedAt ? log : best,
  );
  if (existing?.lastReview && existing.lastReview >= latest.reviewedAt) {
    return { snapshot: existing, changed: false };
  }
  return { snapshot: snapshotFromLog(latest), changed: true };
}

function snapshotFromLog(log: ReviewLogSnapshot): FsrsSnapshot {
  return {
    due: log.dueAfter,
    stability: log.stabilityAfter,
    difficulty: log.difficultyAfter,
    elapsedDays: log.elapsedDays,
    scheduledDays: log.scheduledDays,
    reps: log.reps,
    lapses: log.lapses,
    learningSteps: log.learningSteps,
    state: log.stateAfter,
    lastReview: log.reviewedAt,
  };
}
