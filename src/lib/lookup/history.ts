import "server-only";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";

import { bumpLookupKeys } from "@/lib/lookup/bump";
import type { Database } from "@/lib/supabase/database.types";

type AppClient = SupabaseClient<Database>;

const INPUT_KEY = ":input:";
const SOURCE_KEY = ":input-source:";

export type RecentLookup = { id: string; text: string; label: string };

export async function recordLookupInput(
  supabase: AppClient,
  userId: string,
  text: string,
) {
  if ([...text].length <= 200) {
    await bumpLookupKeys(supabase, [
      { kind: "vocab", lemmaKey: text, readingKey: INPUT_KEY },
    ]);
    revalidatePath("/");
    revalidatePath("/cards", "layout");
    return;
  }

  // The lookup keys are limited to 200 characters. Keep the full input in the
  // existing source table and store its ID in the lookup row for longer inputs.
  const bytes = new TextEncoder().encode(JSON.stringify([userId, text]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(hash.subarray(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const sourceId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const { error } = await supabase.from("source").upsert(
    {
      id: sourceId,
      user_id: userId,
      kind: "analyze",
      raw_input: text,
      ai_output: {},
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (error) {
    console.error("Failed to store lookup input:", error.message);
    return;
  }
  await bumpLookupKeys(supabase, [
    { kind: "vocab", lemmaKey: sourceId, readingKey: SOURCE_KEY },
  ]);
  revalidatePath("/");
  revalidatePath("/cards", "layout");
}

export async function readRecentLookups(supabase: AppClient): Promise<RecentLookup[]> {
  const { data, error } = await supabase
    .from("word_lookup")
    .select("id, kind, lemma_key, reading_key")
    .order("last_looked_up_at", { ascending: false })
    .order("id")
    .limit(5);
  if (error || !data) return [];
  const sourceIds = data
    .filter((row) => row.reading_key === SOURCE_KEY)
    .map((row) => row.lemma_key);
  const sources =
    sourceIds.length > 0
      ? await supabase.from("source").select("id, raw_input").in("id", sourceIds)
      : { data: [] };
  const rawInputs = new Map(sources.data?.map((source) => [source.id, source.raw_input]));
  return data.flatMap((row) => {
    const isInput = row.reading_key === INPUT_KEY || row.reading_key === SOURCE_KEY;
    const text =
      row.reading_key === SOURCE_KEY ? rawInputs.get(row.lemma_key) : row.lemma_key;
    const label = isInput ? "解析" : row.kind === "grammar" ? "文法" : "單字";
    return text ? [{ id: row.id, text, label }] : [];
  });
}
