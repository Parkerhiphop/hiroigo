"use server";

import { revalidatePath } from "next/cache";

import { applyReviewSubmission } from "@/lib/review/apply";
import { loadReviewSummary } from "@/lib/review/queries";
import {
  reviewSubmissionSchema,
  type ReviewSubmission,
  type ReviewSummary,
} from "@/lib/review/schema";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";
import type { FsrsSnapshot } from "@/lib/fsrs/schedule";

/**
 * Writes one rating. It does not re-render any page: the review screen has
 * already moved on, and the done screen reads the summary separately.
 */
export async function submitReview(
  input: ReviewSubmission,
): Promise<
  { ok: true; duplicate: boolean; after: FsrsSnapshot } | { ok: false; message: string }
> {
  const parsed = reviewSubmissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "這次評分的格式不對。" };

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const applied = await applyReviewSubmission(supabase, parsed.data);
  if (!applied.ok) return applied;
  return { ok: true, duplicate: applied.applied.duplicate, after: applied.applied.after };
}

export async function loadReviewSummaryAction(): Promise<
  { ok: true; summary: ReviewSummary } | { ok: false; message: string }
> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const summary = await loadReviewSummary();
  if (!summary) return { ok: false, message: "摘要沒有載入。" };
  return { ok: true, summary };
}

export async function updateNewPerDay(
  formData: FormData,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const raw = Number(formData.get("newPerDay"));
  if (!Number.isInteger(raw) || raw < 0 || raw > 200) {
    return { ok: false, message: "每日新卡上限要介於 0 和 200。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { error } = await supabase
    .from("deck")
    .update({ new_per_day: raw })
    .eq("is_default", true);
  if (error) return { ok: false, message: "每日新卡上限沒有儲存。" };
  revalidatePath("/review");
  revalidatePath("/");
  return { ok: true };
}
