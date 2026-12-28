import { scheduleRating, type FsrsSnapshot, type RatingGrade } from "@/lib/fsrs/schedule";

/** The quick sort's three answers and the first FSRS rating each one stands for. */
export const TRIAGE_CHOICES = [
  { label: "不會", rating: 1, key: "1" },
  { label: "模糊", rating: 2, key: "2" },
  { label: "會", rating: 4, key: "3" },
] as const satisfies readonly { label: string; rating: RatingGrade; key: string }[];

export type TriageRating = (typeof TRIAGE_CHOICES)[number]["rating"];

export function isTriageRating(value: unknown): value is TriageRating {
  return TRIAGE_CHOICES.some(({ rating }) => rating === value);
}

/** A new card's state after its first rating. */
export function triageSchedule(rating: TriageRating, now: Date): FsrsSnapshot {
  return scheduleRating(null, now, rating).after;
}
