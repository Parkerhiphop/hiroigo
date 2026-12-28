import { z } from "zod";

import type { FsrsSnapshot } from "@/lib/fsrs/schedule";

export const reviewSubmissionSchema = z.object({
  id: z.string().uuid(),
  cardId: z.string().uuid(),
  template: z.enum(["recognition", "cloze"]),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  stateBefore: z.number().int().min(0).max(3),
  stateAfter: z.number().int().min(0).max(3),
  reviewedAt: z.string().datetime(),
  dueBefore: z.string().datetime(),
  dueAfter: z.string().datetime(),
  stabilityAfter: z.number().finite(),
  difficultyAfter: z.number().finite(),
  scheduledDays: z.number().int().min(0),
  elapsedDays: z.number().int().min(0),
  reps: z.number().int().min(0),
  lapses: z.number().int().min(0),
  learningSteps: z.number().int().min(0),
  durationMs: z.number().int().min(0).nullable(),
});

export type ReviewSubmission = z.infer<typeof reviewSubmissionSchema>;

export type RatingCounts = {
  again: number;
  hard: number;
  good: number;
  easy: number;
};

export type ReviewSummary = {
  reviewedCount: number;
  durationMs: number;
  ratings: RatingCounts;
  goodOrBetterRatio: number;
  tomorrowDue: number;
};

export type StudyExample = {
  snippet: string;
  translation: string | null;
  audioClipId: string | null;
};

export type StudyCard = {
  id: string;
  type: "vocab" | "grammar" | "sentence";
  template: "recognition" | "cloze";
  lookupCount: number;
  label: string;
  front: string;
  cloze: boolean;
  headline: string;
  reading: string | null;
  meaning: string | null;
  example: string | null;
  translation: string | null;
  notes: string | null;
  source: string | null;
  spokenFront: string;
  spokenBack: string;
  frontAudioClipId?: string | null;
  backAudioClipId?: string | null;
  exampleAudioClipId?: string | null;
  additionalExamples?: StudyExample[];
  fsrs: FsrsSnapshot | null;
};

export type ReviewPayload = {
  dayLabel: string;
  dueCount: number;
  newCount: number;
  newPerDay: number;
  newRemaining: number;
  completedCount: number;
  byType: { vocab: number; grammar: number; sentence: number };
  tomorrowDue: number;
  totalCards: number;
  queue: StudyCard[];
  heldNew: StudyCard[];
  /** Set for focused review: the tag or level, and every card in it for "全部練一輪". */
  focus?: { label: string; all: StudyCard[]; looked?: boolean } | null;
  lookedSummary?: { cardCount: number; dueCount: number };
  error: string | null;
};
