import "server-only";

import { createClient } from "@/lib/supabase/server";

export async function loadTriageCount(): Promise<number> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("triage_cards", { p_limit: 1 });
    if (error) return 0;
    return data[0]?.total ?? 0;
  } catch {
    return 0;
  }
}
