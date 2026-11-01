"use server";

import { redirect } from "next/navigation";

import { parseDisplayName } from "@/lib/auth/display-name";
import { createClient } from "@/lib/supabase/server";
import { getUserId, recordSignInActivity } from "@/lib/supabase/session";

export type DisplayNameActionState = { error?: string; saved?: boolean } | null;

export async function updateDisplayName(
  _previous: DisplayNameActionState,
  formData: FormData,
): Promise<DisplayNameActionState> {
  const parsed = parseDisplayName(String(formData.get("displayName") ?? ""));
  if (!parsed.ok) {
    return { error: "顯示名稱最多 80 個字。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { error: "請先登入。" };

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.value })
    .eq("id", userId);

  if (error) return { error: "顯示名稱沒有存成功。" };
  return { saved: true };
}

export async function recordSignIn() {
  const supabase = await createClient();
  await recordSignInActivity(supabase);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
