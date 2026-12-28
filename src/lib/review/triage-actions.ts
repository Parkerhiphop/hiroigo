"use server";

import { revalidatePath } from "next/cache";

import { isCardId } from "@/lib/cards/id";
import { isCardType } from "@/lib/cards/types";
import { FSRS_VERSION } from "@/lib/fsrs/schedule";
import { TRIAGE_BATCH_SIZE, type TriageCardResult } from "@/lib/review/bulk-triage";
import { templateFor } from "@/lib/review/faces";
import type { TriageAnswer } from "@/lib/review/inline-triage";
import type { SendResult } from "@/lib/review/submit-queue";
import { isTriageRating, triageSchedule, type TriageRating } from "@/lib/review/triage";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

function revalidateReview() {
  revalidatePath("/review");
  revalidatePath("/");
  revalidatePath("/cards", "layout");
}

type AppClient = Awaited<ReturnType<typeof createClient>>;

async function applyTriage(
  supabase: AppClient,
  cardId: string,
  rating: TriageRating,
  submission?: Pick<TriageAnswer, "logId" | "reviewedAt">,
): Promise<TriageCardResult & { permanent?: true }> {
  const { data: card, error: cardError } = await supabase
    .from("card")
    .select("type")
    .eq("id", cardId)
    .maybeSingle();
  if (submission && cardError) throw cardError;
  if (!card || !isCardType(card.type))
    return {
      cardId,
      status: "failed",
      message: "找不到這張卡。",
      ...(submission && { permanent: true }),
    };

  const now = submission ? new Date(submission.reviewedAt) : new Date();
  const after = triageSchedule(rating, now);
  const logId = submission?.logId ?? crypto.randomUUID();
  const { error } = await supabase.rpc("apply_triage", {
    p_id: logId,
    p_card_id: cardId,
    p_template: templateFor(card.type),
    p_rating: rating,
    p_reviewed_at: submission?.reviewedAt ?? now.toISOString(),
    p_due_after: after.due,
    p_state_after: after.state,
    p_stability_after: after.stability,
    p_difficulty_after: after.difficulty,
    p_scheduled_days: after.scheduledDays,
    p_reps: after.reps,
    p_learning_steps: after.learningSteps,
    p_fsrs_version: FSRS_VERSION,
  });
  if (error?.code === "23505") {
    if (submission && (await triageLogExists(supabase, logId, cardId))) {
      return { cardId, status: "applied", logId, due: after.due };
    }
    return { cardId, status: "skipped" };
  }
  if (
    submission &&
    ((error?.code === "42501" && error.message === "card not found") ||
      error?.code === "23503")
  ) {
    return { cardId, status: "failed", message: "找不到這張卡。", permanent: true };
  }
  if (error) return { cardId, status: "failed", message: "沒有送出，請再按一次" };
  return { cardId, status: "applied", logId, due: after.due };
}

async function triageLogExists(supabase: AppClient, logId: string, cardId?: string) {
  const query = supabase
    .from("review_log")
    .select("id")
    .eq("id", logId)
    .eq("source", "triage");
  if (cardId) query.eq("card_id", cardId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return !!data;
}

const BAD_SUBMISSION = {
  ok: false,
  message: "這次的格式不對。",
  permanent: true,
} as const;
const RETRY_SUBMISSION = { ok: false, message: "沒有送出，請再按一次" } as const;

export async function submitTriage(input: unknown): Promise<SendResult> {
  if (!input || typeof input !== "object") return BAD_SUBMISSION;
  const { kind, cardId, logId, rating, reviewedAt } = input as Record<string, unknown>;
  if (
    (kind !== "rate" && kind !== "undo") ||
    typeof cardId !== "string" ||
    !isCardId(cardId) ||
    typeof logId !== "string" ||
    !isCardId(logId)
  )
    return BAD_SUBMISSION;

  const supabase = await createClient();
  if (kind === "rate") {
    if (typeof reviewedAt !== "string" || !isTriageRating(rating)) return BAD_SUBMISSION;
    const time = Date.parse(reviewedAt);
    if (!Number.isFinite(time) || time > Date.now() + 5 * 60_000) return BAD_SUBMISSION;
    if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };
    // Normalize accepted date formats for Postgres, preserving the tap instant.
    const result = await applyTriage(supabase, cardId, rating, {
      logId,
      reviewedAt: new Date(time).toISOString(),
    });
    if (result.status === "applied") return { ok: true };
    if (result.status === "skipped") {
      return { ok: false, permanent: true, message: "這張卡已經複習過了。" };
    }
    return result.permanent
      ? { ok: false, permanent: true, message: result.message }
      : RETRY_SUBMISSION;
  }

  if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };
  const { data, error } = await supabase.rpc("undo_triage", { p_log_id: logId });
  if (error) return RETRY_SUBMISSION;
  if (data || !(await triageLogExists(supabase, logId))) return { ok: true };
  return { ok: false, permanent: true, message: "這張卡已經複習過，不能改。" };
}

function validIds(ids: string[]) {
  return (
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= TRIAGE_BATCH_SIZE &&
    ids.every((id) => typeof id === "string" && isCardId(id))
  );
}

export async function triageCards(
  ids: string[],
  rating: unknown,
): Promise<Result<{ cards: TriageCardResult[] }>> {
  if (!validIds(ids) || !isTriageRating(rating))
    return { ok: false, message: "這次的格式不對。" };
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };

  const cards = await Promise.all(
    [...new Set(ids)].map(async (id): Promise<TriageCardResult> => {
      try {
        return await applyTriage(supabase, id, rating);
      } catch {
        return { cardId: id, status: "failed", message: "沒有送出，請再按一次" };
      }
    }),
  );
  if (cards.some(({ status }) => status === "applied")) revalidateReview();
  return { ok: true, cards };
}

async function restoreTriage(supabase: AppClient, logId: string) {
  const { data, error } = await supabase.rpc("undo_triage", { p_log_id: logId });
  return !error && !!data;
}

export async function undoTriageCards(
  ids: string[],
): Promise<Result<{ restored: string[] }>> {
  if (!validIds(ids)) return { ok: false, message: "這次的格式不對。" };
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };

  const logs = [...new Set(ids)];
  const results = await Promise.allSettled(logs.map((id) => restoreTriage(supabase, id)));
  const restored = logs.filter(
    (_, index) => results[index].status === "fulfilled" && results[index].value,
  );
  if (restored.length) revalidateReview();
  return { ok: true, restored };
}
