"use server";

import { revalidatePath } from "next/cache";

import {
  normalizeReadingText,
  readingCharCount,
  readingTextConflictMessage,
  readingTextHash,
  readingTitleForPlay,
  readingTitleForSave,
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

const SESSION_COLUMNS = "id, title, text, char_count, created_at, last_played_at";

export async function listReadingSessions(): Promise<ReadingSessionView[]> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return [];
  const { data, error } = await supabase
    .from("reading_session")
    .select(SESSION_COLUMNS)
    .order("last_played_at", { ascending: false });
  if (error || !data) return [];
  return data.map(toView);
}

export async function startReadingSession(
  text: string,
  title = "",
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

  const hash = await readingTextHash(normalized);
  const { data: existing, error: lookupError } = await supabase
    .from("reading_session")
    .select(SESSION_COLUMNS)
    .eq("text_hash", hash)
    .order("last_played_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lookupError) return { ok: false, message: "朗讀紀錄沒有寫入。" };

  const nextTitle = readingTitleForPlay(title, existing?.title ?? null);
  if (!nextTitle) return { ok: false, message: "標題請留在 80 個字以內。" };

  const playedAt = new Date().toISOString();
  if (existing) {
    const { error } = await supabase
      .from("reading_session")
      .update({ last_played_at: playedAt, title: nextTitle })
      .eq("id", existing.id);
    if (error) return { ok: false, message: "朗讀紀錄沒有更新。" };
    revalidatePath("/shadowing");
    return {
      ok: true,
      session: { ...toView(existing), title: nextTitle, lastPlayedAt: playedAt },
    };
  }

  const { data, error } = await supabase
    .from("reading_session")
    .insert({
      user_id: userId,
      title: nextTitle,
      text: normalized,
      text_hash: hash,
      char_count: charCount,
      last_played_at: playedAt,
    })
    .select(SESSION_COLUMNS)
    .single();
  if (error?.code === "23505") {
    const { data: winner } = await supabase
      .from("reading_session")
      .select(SESSION_COLUMNS)
      .eq("text_hash", hash)
      .maybeSingle();
    if (winner) {
      const racedTitle = readingTitleForPlay(title, winner.title);
      if (!racedTitle) return { ok: false, message: "標題請留在 80 個字以內。" };
      const { error: updateError } = await supabase
        .from("reading_session")
        .update({ last_played_at: playedAt, title: racedTitle })
        .eq("id", winner.id);
      if (updateError) return { ok: false, message: "朗讀紀錄沒有更新。" };
      revalidatePath("/shadowing");
      return {
        ok: true,
        session: { ...toView(winner), title: racedTitle, lastPlayedAt: playedAt },
      };
    }
  }
  if (error || !data) return { ok: false, message: "朗讀紀錄沒有寫入。" };
  revalidatePath("/shadowing");
  return { ok: true, session: toView(data) };
}

export async function updateReadingSession(
  id: string,
  text: string,
): Promise<{ ok: true; session: ReadingSessionView } | { ok: false; message: string }> {
  const normalized = normalizeReadingText(text);
  const charCount = readingCharCount(normalized);
  if (!id) return { ok: false, message: "找不到這段朗讀。" };
  if (charCount === 0) return { ok: false, message: "沒有可以朗讀的文字。" };
  if (charCount > READING_TEXT_LIMIT) {
    return { ok: false, message: "這段超過 20000 字，沒有寫進朗讀紀錄。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };

  const hash = await readingTextHash(normalized);
  const conflict = await conflictingTitle(supabase, hash, id);
  if (conflict) return { ok: false, message: readingTextConflictMessage(conflict) };

  const playedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("reading_session")
    .update({
      text: normalized,
      text_hash: hash,
      char_count: charCount,
      last_played_at: playedAt,
    })
    .eq("id", id)
    .select(SESSION_COLUMNS)
    .single();
  if (error?.code === "23505") {
    const winner = await conflictingTitle(supabase, hash, id);
    return {
      ok: false,
      message: readingTextConflictMessage(winner ?? "另一段朗讀"),
    };
  }
  if (error || !data) return { ok: false, message: "話稿沒有更新。" };
  revalidatePath("/shadowing");
  return { ok: true, session: toView(data) };
}

export async function renameReadingSession(
  id: string,
  title: string,
): Promise<{ ok: true; title: string } | { ok: false; message: string }> {
  const next = readingTitleForSave(title);
  if (!id || !next) return { ok: false, message: "標題請留在 80 個字以內。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { error } = await supabase
    .from("reading_session")
    .update({ title: next })
    .eq("id", id);
  if (error) return { ok: false, message: "標題沒有更新。" };
  revalidatePath("/shadowing");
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
  revalidatePath("/shadowing");
  return { ok: true };
}

async function conflictingTitle(
  supabase: Awaited<ReturnType<typeof createClient>>,
  hash: string,
  id: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("reading_session")
    .select("title")
    .eq("text_hash", hash)
    .neq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return data.title;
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
