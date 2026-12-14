import { readAutoplayAudio } from "@/lib/settings/app-settings";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

/** Auto-play follows the account. Any read failure means off. */
export async function loadAutoplayAudio(): Promise<boolean> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return false;
  const { data } = await supabase
    .from("profiles")
    .select("settings")
    .eq("id", userId)
    .maybeSingle();
  return readAutoplayAudio(data?.settings);
}
