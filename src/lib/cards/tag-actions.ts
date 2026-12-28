"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isCardId } from "@/lib/cards/id";
import {
  loadTagSummary,
  loadVisibleCardTags,
  matchingCardIds,
  type TagSummary,
} from "@/lib/cards/queries";
import { parseCardSearch } from "@/lib/cards/search";
import {
  isJlptLevel,
  MAX_SAVED_TAG_CARDS,
  normalizeTag,
  tagError,
} from "@/lib/cards/tags";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";
import { startOfNextAppDay } from "@/lib/time";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const CHUNK = 1000;

const applySchema = z.object({
  cardIds: z.array(z.string()).max(CHUNK).optional(),
  /** The card list's query string, for "select all matching". */
  matching: z.record(z.string(), z.string()).optional(),
  add: z.array(z.string()).max(20).default([]),
  remove: z.array(z.string()).max(20).default([]),
});

function revalidateCards() {
  revalidatePath("/cards", "layout");
  revalidatePath("/review");
}

export async function applyCardTags(
  input: z.input<typeof applySchema>,
): Promise<Result<{ count: number }>> {
  const parsed = applySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "這次的格式不對。" };
  const { add, remove, cardIds, matching } = parsed.data;
  for (const tag of [...add, ...remove]) {
    const error = tagError(tag);
    if (error) return { ok: false, message: error };
  }
  if (add.length === 0 && remove.length === 0) {
    return { ok: false, message: "先選一個標籤。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  let ids: string[];
  try {
    ids = matching
      ? await matchingCardIds(parseCardSearch(matching))
      : (cardIds ?? []).filter(isCardId);
  } catch {
    return { ok: false, message: "沒有找到要加標籤的卡片。" };
  }
  if (ids.length === 0) return { ok: false, message: "還沒有選卡片。" };

  let count = 0;
  for (let start = 0; start < ids.length; start += CHUNK) {
    const { data, error } = await supabase.rpc("card_tags_apply", {
      p_card_ids: ids.slice(start, start + CHUNK),
      p_add: add.map(normalizeTag),
      p_remove: remove.map(normalizeTag),
    });
    if (error) {
      return {
        ok: false,
        message:
          error.code === "23514"
            ? "一張卡最多 20 個標籤。"
            : count > 0
              ? `已更新 ${count} 張，其餘沒有存到，請再試一次。`
              : "標籤沒有存到，請再試一次。",
      };
    }
    count += data ?? 0;
  }
  revalidateCards();
  return { ok: true, count };
}

const savedIdsSchema = z.array(z.string()).max(MAX_SAVED_TAG_CARDS);

export async function readSavedCardTags(
  input: string[],
): Promise<Result<{ tags: Record<string, string[]> }>> {
  const parsed = savedIdsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "標籤沒有載入。" };
  const ids = [...new Set(parsed.data.filter(isCardId))];
  if (!ids.length) return { ok: true, tags: {} };
  try {
    const supabase = await createClient();
    if (!(await getUserId(supabase))) return { ok: false, message: "請先登入。" };
    return { ok: true, tags: await loadVisibleCardTags(supabase, ids) };
  } catch {
    return { ok: false, message: "標籤沒有載入。" };
  }
}

export async function listTagOptions(): Promise<Result<{ tags: TagSummary[] }>> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  try {
    return { ok: true, tags: await loadTagSummary(startOfNextAppDay(new Date())) };
  } catch {
    return { ok: false, message: "標籤沒有載入。" };
  }
}

export async function setCardLevel(cardId: string, level: unknown): Promise<Result> {
  if (!isCardId(cardId)) return { ok: false, message: "找不到這張卡。" };
  if (level !== null && !isJlptLevel(level)) {
    return { ok: false, message: "N 級要是 N1 到 N5。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { error } = await supabase
    .from("card")
    .update({ jlpt_level: level })
    .eq("id", cardId);
  if (error) return { ok: false, message: "N 級沒有存到，請再試一次。" };
  revalidateCards();
  return { ok: true };
}
