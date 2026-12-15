"use server";

import { revalidatePath } from "next/cache";

import { isCardId } from "@/lib/cards/id";
import { isCardType } from "@/lib/cards/types";
import { FSRS_VERSION } from "@/lib/fsrs/schedule";
import { templateFor } from "@/lib/review/faces";
import {
  isTriageRating,
  parseTriageFilter,
  triageSchedule,
  type TriageCard,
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

export async function triageCard(
  cardId: string,
  rating: unknown,
): Promise<Result<{ logId: string; due: string }>> {
  if (!isCardId(cardId) || !isTriageRating(rating)) {
    return { ok: false, message: "這次的格式不對。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { data: card } = await supabase
    .from("card")
    .select("type")
    .eq("id", cardId)
    .maybeSingle();
  if (!card || !isCardType(card.type)) return { ok: false, message: "找不到這張卡。" };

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
  if (error) {
    return {
      ok: false,
      message: error.code === "23505" ? "這張卡已經複習過了。" : "沒有送出，請再按一次",
    };
  }
  revalidateReview();
  return { ok: true, logId, due: after.due };
}

export async function undoTriage(logId: string): Promise<Result> {
  if (!isCardId(logId)) return { ok: false, message: "這次的格式不對。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { data, error } = await supabase.rpc("undo_triage", { p_log_id: logId });
  if (error || !data) return { ok: false, message: "這張卡已經不能復原了。" };
  revalidateReview();
  return { ok: true };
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
