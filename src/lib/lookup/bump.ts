import "server-only";

import { revalidatePath } from "next/cache";

import { lookupKeyId, type LookupKey } from "@/lib/lookup/keys";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type AppClient = SupabaseClient<Database>;

export async function bumpLookupKeys(
  supabase: AppClient,
  keys: readonly (LookupKey & { cardId?: string | null })[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const key of keys) {
    const kind = key.kind === "grammar" ? "grammar" : "vocab";
    const { data, error } = await supabase.rpc("bump_word_lookup", {
      p_lemma_key: key.lemmaKey,
      p_reading_key: key.readingKey,
      p_card_id: key.cardId ?? undefined,
      p_kind: kind,
    });
    if (error) {
      console.error("Failed to bump lookup:", error.message);
      continue;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.lookup_count !== "number") continue;
    counts.set(
      lookupKeyId({
        kind: row.kind === "grammar" ? "grammar" : "vocab",
        lemmaKey: row.lemma_key,
        readingKey: row.reading_key,
      }),
      row.lookup_count,
    );
  }
  if (counts.size > 0) revalidatePath("/history");
  return counts;
}
