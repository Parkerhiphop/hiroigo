import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";

type AppClient = SupabaseClient<Database>;

export async function getUserId(supabase: AppClient): Promise<string | null> {
  const { data, error } = await supabase.auth.getClaims();
  if (error) return null;
  const sub = data?.claims?.sub;
  return typeof sub === "string" && sub.length > 0 ? sub : null;
}

/**
 * Stamp last_active_at. Called only from sign-in paths (magic link, Google,
 * passkey), not from ordinary page views.
 */
export async function recordSignInActivity(supabase: AppClient): Promise<void> {
  const userId = await getUserId(supabase);
  if (!userId) return;

  const { error } = await supabase
    .from("profiles")
    .update({ last_active_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) {
    console.error("Failed to record last_active_at:", error.message);
  }
}
