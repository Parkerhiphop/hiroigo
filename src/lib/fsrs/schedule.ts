import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  State,
  type Card,
  type Grade,
} from "ts-fsrs";

/** Pinned scheduler. Fuzz is off so a fixed `now` always yields the same card. */
export const FSRS_VERSION = "ts-fsrs@5.4.2/FSRS-6";

const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    enable_fuzz: false,
    enable_short_term: true,
  }),
);

export type RatingGrade = 1 | 2 | 3 | 4;

export type FsrsSnapshot = {
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  learningSteps: number;
  state: number;
  lastReview: string | null;
};

export type ScheduledReview = {
  rating: RatingGrade;
  before: FsrsSnapshot;
  after: FsrsSnapshot;
};

const RATINGS: readonly RatingGrade[] = [1, 2, 3, 4];

export function isRatingGrade(value: number): value is RatingGrade {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function emptySnapshot(now: Date): FsrsSnapshot {
  return fromCard(createEmptyCard(now));
}

/**
 * Next FSRS state for one rating. Lookup weight is not an input: the same
 * card and instant always schedule the same due, stability, and difficulty.
 */
export function scheduleRating(
  snapshot: FsrsSnapshot | null,
  now: Date,
  rating: RatingGrade,
): ScheduledReview {
  const card = toCard(snapshot, now);
  const next = scheduler.next(card, now, rating as Grade);
  return { rating, before: fromCard(card), after: fromCard(next.card) };
}

export function previewSchedules(
  snapshot: FsrsSnapshot | null,
  now: Date,
): Record<RatingGrade, ScheduledReview> {
  const reviews = {} as Record<RatingGrade, ScheduledReview>;
  for (const rating of RATINGS) reviews[rating] = scheduleRating(snapshot, now, rating);
  return reviews;
}

/** Short label for the interval a rating would schedule. */
export function formatInterval(due: Date, now: Date): string {
  const ms = due.getTime() - now.getTime();
  if (ms < 60_000) return "<1 分";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} 分`;
  const hours = Math.round(ms / 3_600_000);
  if (hours < 24) return `${hours} 小時`;
  return `${Math.max(1, Math.round(ms / 86_400_000))} 天`;
}

export function intervalLabel(
  snapshot: FsrsSnapshot | null,
  now: Date,
  rating: RatingGrade,
): string {
  const review = scheduleRating(snapshot, now, rating);
  return formatInterval(new Date(review.after.due), now);
}

/** Learning and relearning steps come back in the same session. */
export function returnsInSession(snapshot: FsrsSnapshot): boolean {
  return snapshot.state === State.Learning || snapshot.state === State.Relearning;
}

function fromCard(card: Card): FsrsSnapshot {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: Math.round(card.elapsed_days),
    scheduledDays: Math.round(card.scheduled_days),
    reps: card.reps,
    lapses: card.lapses,
    learningSteps: card.learning_steps,
    state: card.state,
    lastReview: card.last_review ? card.last_review.toISOString() : null,
  };
}

function toCard(snapshot: FsrsSnapshot | null, now: Date): Card {
  if (!snapshot) return createEmptyCard(now);
  return {
    due: new Date(snapshot.due),
    stability: snapshot.stability,
    difficulty: snapshot.difficulty,
    elapsed_days: snapshot.elapsedDays,
    scheduled_days: snapshot.scheduledDays,
    learning_steps: snapshot.learningSteps,
    reps: snapshot.reps,
    lapses: snapshot.lapses,
    state: snapshot.state as State,
    last_review: snapshot.lastReview ? new Date(snapshot.lastReview) : undefined,
  };
}
