import "server-only";

import { FSRS_VERSION, type FsrsSnapshot } from "@/lib/fsrs/schedule";
import { recomputeReviewState } from "@/lib/review/recompute";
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
  userId: string,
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

  const { error: insertError } = await supabase.from("review_log").insert({
    id: submission.id,
    user_id: userId,
    card_id: submission.cardId,
    template: submission.template,
    rating: submission.rating,
    state_before: submission.stateBefore,
    state_after: submission.stateAfter,
    reviewed_at: submission.reviewedAt,
    due_before: submission.dueBefore,
    due_after: submission.dueAfter,
    stability_after: submission.stabilityAfter,
    difficulty_after: submission.difficultyAfter,
    scheduled_days: submission.scheduledDays,
    elapsed_days: submission.elapsedDays,
    reps: submission.reps,
    lapses: submission.lapses,
    learning_steps: submission.learningSteps,
    duration_ms: submission.durationMs,
  });
  const duplicate = insertError?.code === "23505";
  if (insertError && !duplicate) {
    console.error("Failed to insert review log:", insertError.message);
    return { ok: false, message: "這次評分沒有記下來。" };
  }

  const applied = await recomputeCard(
    supabase,
    userId,
    submission.cardId,
    submission.template,
  );
  if (!applied) return { ok: false, message: "複習狀態沒有更新。" };
  return { ok: true, applied: { cardId: submission.cardId, duplicate, after: applied } };
}

async function recomputeCard(
  supabase: AppClient,
  userId: string,
  cardId: string,
  template: ReviewSubmission["template"],
): Promise<FsrsSnapshot | null> {
  const [{ data: logs, error: logError }, { data: state, error: stateError }] =
    await Promise.all([
      supabase
        .from("review_log")
        .select(
          "id, reviewed_at, due_after, stability_after, difficulty_after, elapsed_days, scheduled_days, reps, lapses, learning_steps, state_after",
        )
        .eq("card_id", cardId)
        .eq("template", template),
      supabase
        .from("review_state")
        .select(
          "due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, learning_steps, state, last_review",
        )
        .eq("card_id", cardId)
        .eq("template", template)
        .maybeSingle(),
    ]);
  if (logError || stateError || !logs) {
    console.error(
      "Failed to recompute review:",
      logError?.message ?? stateError?.message,
    );
    return null;
  }

  const existing = state ? snapshotFromState(state) : null;
  const result = recomputeReviewState(
    existing,
    logs.map((log) => ({
      id: log.id,
      reviewedAt: log.reviewed_at,
      dueAfter: log.due_after,
      stabilityAfter: log.stability_after,
      difficultyAfter: log.difficulty_after,
      elapsedDays: log.elapsed_days,
      scheduledDays: log.scheduled_days,
      reps: log.reps,
      lapses: log.lapses,
      learningSteps: log.learning_steps,
      stateAfter: log.state_after,
    })),
  );
  const snapshot = result.snapshot;
  if (!snapshot) return null;
  if (result.changed) {
    const { error } = await supabase.from("review_state").upsert(
      {
        user_id: userId,
        card_id: cardId,
        template,
        state: snapshot.state,
        due: snapshot.due,
        stability: snapshot.stability,
        difficulty: snapshot.difficulty,
        elapsed_days: snapshot.elapsedDays,
        scheduled_days: snapshot.scheduledDays,
        reps: snapshot.reps,
        lapses: snapshot.lapses,
        learning_steps: snapshot.learningSteps,
        last_review: snapshot.lastReview,
        fsrs_version: FSRS_VERSION,
      },
      { onConflict: "user_id,card_id,template" },
    );
    if (error) {
      console.error("Failed to store review state:", error.message);
      return null;
    }
  }
  return snapshot;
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
