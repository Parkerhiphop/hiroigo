import "server-only";

import { FSRS_VERSION, type FsrsSnapshot } from "@/lib/fsrs/schedule";
import type { ReviewSubmission } from "@/lib/review/schema";
import { templateFor } from "@/lib/review/faces";
import { isCardType } from "@/lib/cards/types";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type AppClient = SupabaseClient<Database>;

export type AppliedReview = {
  cardId: string;
  duplicate: boolean;
  after: FsrsSnapshot;
};

export async function applyReviewSubmission(
  supabase: AppClient,
  submission: ReviewSubmission,
): Promise<{ ok: true; applied: AppliedReview } | { ok: false; message: string }> {
  const { data: card, error: cardError } = await supabase
    .from("card")
    .select("id, type")
    .eq("id", submission.cardId)
    .maybeSingle();
  if (cardError || !card || !isCardType(card.type)) {
    return { ok: false, message: "找不到這張卡片。" };
  }
  if (templateFor(card.type) !== submission.template) {
    return { ok: false, message: "這張卡片的複習模板不對。" };
  }

  const { data: state, error } = await supabase
    .rpc("apply_review", {
      p_id: submission.id,
      p_card_id: submission.cardId,
      p_template: submission.template,
      p_rating: submission.rating,
      p_state_before: submission.stateBefore,
      p_state_after: submission.stateAfter,
      p_reviewed_at: submission.reviewedAt,
      p_due_before: submission.dueBefore,
      p_due_after: submission.dueAfter,
      p_stability_after: submission.stabilityAfter,
      p_difficulty_after: submission.difficultyAfter,
      p_scheduled_days: submission.scheduledDays,
      p_elapsed_days: submission.elapsedDays,
      p_reps: submission.reps,
      p_lapses: submission.lapses,
      p_learning_steps: submission.learningSteps,
      p_fsrs_version: FSRS_VERSION,
      p_duration_ms: submission.durationMs ?? undefined,
    })
    .maybeSingle();
  if (error) {
    console.error("Failed to apply review:", error.code);
    return { ok: false, message: "這次評分沒有記下來。" };
  }
  if (!state) return { ok: false, message: "複習狀態沒有更新。" };
  return {
    ok: true,
    applied: {
      cardId: submission.cardId,
      duplicate: state.duplicate,
      after: snapshotFromState(state),
    },
  };
}

function snapshotFromState(state: {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review: string | null;
}): FsrsSnapshot {
  return {
    due: state.due,
    stability: state.stability,
    difficulty: state.difficulty,
    elapsedDays: state.elapsed_days,
    scheduledDays: state.scheduled_days,
    reps: state.reps,
    lapses: state.lapses,
    learningSteps: state.learning_steps,
    state: state.state,
    lastReview: state.last_review,
  };
}
