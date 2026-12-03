import "server-only";

import type { LookupKey } from "@/lib/lookup/keys";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type AppClient = SupabaseClient<Database>;

export async function bumpLookupKeys(
  supabase: AppClient,
  keys: readonly (LookupKey & { cardId?: string | null })[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const key of keys) {
    const { data, error } = await supabase.rpc("bump_word_lookup", {
      p_lemma_key: key.lemmaKey,
      p_reading_key: key.readingKey,
      p_card_id: key.cardId ?? undefined,
    });
    if (error) {
      console.error("Failed to bump lookup:", error.message);
      continue;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.lookup_count !== "number") continue;
    counts.set(`${row.lemma_key}\u001f${row.reading_key}`, row.lookup_count);
  }
  return counts;
}
