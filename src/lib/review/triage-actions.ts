"use server";

import { revalidatePath } from "next/cache";

import { isCardId } from "@/lib/cards/id";
import { isCardType } from "@/lib/cards/types";
import { FSRS_VERSION } from "@/lib/fsrs/schedule";
import { TRIAGE_BATCH_SIZE, type TriageCardResult } from "@/lib/review/bulk-triage";
import { templateFor } from "@/lib/review/faces";
import {
  isTriageRating,
  parseTriageFilter,
  triageSchedule,
  type TriageCard,
  type TriageRating,
} from "@/lib/review/triage";
import { loadTriageCards } from "@/lib/review/triage-queries";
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
): Promise<TriageCardResult> {
  const { data: card } = await supabase
    .from("card")
    .select("type")
    .eq("id", cardId)
    .maybeSingle();
  if (!card || !isCardType(card.type))
    return { cardId, status: "failed", message: "找不到這張卡。" };

  const now = new Date();
  const after = triageSchedule(rating, now);
  const logId = crypto.randomUUID();
  const { error } = await supabase.rpc("apply_triage", {
    p_id: logId,
    p_card_id: cardId,
    p_template: templateFor(card.type),
    p_rating: rating,
    p_reviewed_at: now.toISOString(),
    p_due_after: after.due,
    p_state_after: after.state,
    p_stability_after: after.stability,
    p_difficulty_after: after.difficulty,
    p_scheduled_days: after.scheduledDays,
    p_reps: after.reps,
    p_learning_steps: after.learningSteps,
    p_fsrs_version: FSRS_VERSION,
  });
  if (error?.code === "23505") return { cardId, status: "skipped" };
  if (error) return { cardId, status: "failed", message: "沒有送出，請再按一次" };
  return { cardId, status: "applied", logId, due: after.due };
}

export async function triageCard(
  cardId: string,
  rating: unknown,
): Promise<Result<{ logId: string; due: string }>> {
  if (!isCardId(cardId) || !isTriageRating(rating)) {
    return { ok: false, message: "這次的格式不對。" };
  }
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };
  const result = await applyTriage(supabase, cardId, rating);
  if (result.status !== "applied") {
    return {
      ok: false,
      message: result.status === "skipped" ? "這張卡已經複習過了。" : result.message,
    };
  }
  revalidateReview();
  return { ok: true, logId: result.logId, due: result.due };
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

export async function undoTriage(logId: string): Promise<Result> {
  if (!isCardId(logId)) return { ok: false, message: "這次的格式不對。" };
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };
  if (!(await restoreTriage(supabase, logId)))
    return { ok: false, message: "這張卡已經不能復原了。" };
  revalidateReview();
  return { ok: true };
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

export async function moreTriageCards(
  params: Record<string, string>,
): Promise<Result<{ cards: TriageCard[]; total: number }>> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  try {
    return { ok: true, ...(await loadTriageCards(parseTriageFilter(params))) };
  } catch {
    return { ok: false, message: "卡片沒有載入。" };
  }
}
