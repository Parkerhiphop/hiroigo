"use server";

import { revalidatePath } from "next/cache";

import {
  normalizeReadingText,
  readingCharCount,
  readingTitle,
  READING_TEXT_LIMIT,
} from "@/lib/read-aloud/session";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export type ReadingSessionView = {
  id: string;
  title: string;
  text: string;
  charCount: number;
  createdAt: string;
  lastPlayedAt: string;
};

export async function listReadingSessions(): Promise<ReadingSessionView[]> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return [];
  const { data, error } = await supabase
    .from("reading_session")
    .select("id, title, text, char_count, created_at, last_played_at")
    .order("last_played_at", { ascending: false });
  if (error || !data) return [];
  return data.map(toView);
}

export async function startReadingSession(
  text: string,
): Promise<{ ok: true; session: ReadingSessionView } | { ok: false; message: string }> {
  const normalized = normalizeReadingText(text);
  const charCount = readingCharCount(normalized);
  if (charCount === 0) return { ok: false, message: "沒有可以朗讀的文字。" };
  if (charCount > READING_TEXT_LIMIT) {
    return { ok: false, message: "這段超過 20000 字，沒有寫進朗讀紀錄。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const { data: existing, error: lookupError } = await supabase
    .from("reading_session")
    .select("id, title, text, char_count, created_at")
    .eq("text", normalized)
    .order("last_played_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lookupError) return { ok: false, message: "朗讀紀錄沒有寫入。" };

  const playedAt = new Date().toISOString();
  if (existing) {
    const { error } = await supabase
      .from("reading_session")
      .update({ last_played_at: playedAt })
      .eq("id", existing.id);
    if (error) return { ok: false, message: "朗讀紀錄沒有更新。" };
    revalidatePath("/read");
    return {
      ok: true,
      session: {
        id: existing.id,
        title: existing.title,
        text: existing.text,
        charCount: existing.char_count,
        createdAt: existing.created_at,
        lastPlayedAt: playedAt,
      },
    };
  }

  const { data, error } = await supabase
    .from("reading_session")
    .insert({
      user_id: userId,
      title: readingTitle(normalized),
      text: normalized,
      char_count: charCount,
      last_played_at: playedAt,
    })
    .select("id, title, text, char_count, created_at, last_played_at")
    .single();
  if (error || !data) return { ok: false, message: "朗讀紀錄沒有寫入。" };
  revalidatePath("/read");
  return { ok: true, session: toView(data) };
}

export async function renameReadingSession(
  id: string,
  title: string,
): Promise<{ ok: true; title: string } | { ok: false; message: string }> {
  const next = title.trim();
  if (!id || [...next].length < 1 || [...next].length > 80) {
    return { ok: false, message: "標題請留在 80 個字以內。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { error } = await supabase
    .from("reading_session")
    .update({ title: next })
    .eq("id", id);
  if (error) return { ok: false, message: "標題沒有更新。" };
  revalidatePath("/read");
  return { ok: true, title: next };
}

export async function deleteReadingSession(
  id: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!id) return { ok: false, message: "找不到這段朗讀。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { error } = await supabase.from("reading_session").delete().eq("id", id);
  if (error) return { ok: false, message: "沒有刪除這段朗讀。" };
  revalidatePath("/read");
  return { ok: true };
}

function toView(row: {
  id: string;
  title: string;
  text: string;
  char_count: number;
  created_at: string;
  last_played_at: string;
}): ReadingSessionView {
  return {
    id: row.id,
    title: row.title,
    text: row.text,
    charCount: row.char_count,
    createdAt: row.created_at,
    lastPlayedAt: row.last_played_at,
  };
}
