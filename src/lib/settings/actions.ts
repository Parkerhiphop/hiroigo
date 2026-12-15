"use server";

import { revalidatePath } from "next/cache";

import { withAutoplayAudio } from "@/lib/settings/app-settings";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export async function updateAutoplayAudio(
  enabled: unknown,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (typeof enabled !== "boolean") return { ok: false, message: "設定的格式不對。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, message: "請先登入。" };
  const { data, error: readError } = await supabase
    .from("profiles")
    .select("settings")
    .eq("id", userId)
    .maybeSingle();
  if (readError || !data) return { ok: false, message: "沒有存到，請再試一次" };
  const { error } = await supabase
    .from("profiles")
    .update({ settings: withAutoplayAudio(data.settings, enabled) })
    .eq("id", userId);
  if (error) return { ok: false, message: "沒有存到，請再試一次" };
  revalidatePath("/review");
  revalidatePath("/settings");
  return { ok: true };
}
