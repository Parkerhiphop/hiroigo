import "server-only";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";

import { bumpLookupKeys } from "@/lib/lookup/bump";
import {
  buildHistoryCursorCondition,
  classifyLookup,
  INPUT_KEY,
  SOURCE_KEY,
  type HistoryCursor,
  type HistoryKind,
} from "@/lib/lookup/history-rules";
import { savedLookupMatcher } from "@/lib/lookup/saved";
import { selectAll } from "@/lib/supabase/select-all";
import type { Database } from "@/lib/supabase/database.types";

type AppClient = SupabaseClient<Database>;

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
  const { lookups } = await resolveLookups(supabase, data);
  return lookups.map(({ id, text, label }) => ({ id, text, label }));
}

type LookupRow = Pick<
  Database["public"]["Tables"]["word_lookup"]["Row"],
  "id" | "kind" | "lemma_key" | "reading_key"
>;

export type HistoryLookup = RecentLookup & {
  count: number;
  lastLookedUpAt: string;
  reading: string;
  cardIds: string[];
};
export type HistoryPage = { rows: HistoryLookup[]; nextCursor: HistoryCursor | null };

const PAGE_SIZE = 50;

export async function readLookupHistory(
  supabase: AppClient,
  kind: HistoryKind,
  cursor?: HistoryCursor,
): Promise<HistoryPage | null> {
  let query = supabase
    .from("word_lookup")
    .select("id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at, card_id");

  if (kind === "input") query = query.in("reading_key", [INPUT_KEY, SOURCE_KEY]);
  if (kind === "grammar") query = query.eq("kind", "grammar");
  if (kind === "vocab" || kind === "unsaved") {
    query = query
      .eq("kind", "vocab")
      .not("reading_key", "in", `(${INPUT_KEY},${SOURCE_KEY})`);
  }
  if (cursor) query = query.or(buildHistoryCursorCondition(cursor));

  const [cards, result] = await Promise.all([
    readSavedMatcher(supabase, true),
    kind === "unsaved"
      ? selectAll(query, [
          { column: "last_looked_up_at", ascending: false },
          { column: "id" },
        ])
      : query
          .order("last_looked_up_at", { ascending: false })
          .order("id")
          .limit(PAGE_SIZE + 1),
  ]);
  if (!cards || result.error || !result.data) return null;

  const data =
    kind === "unsaved" ? result.data.filter((row) => !cards(row).length) : result.data;
  const page = data.slice(0, PAGE_SIZE);
  const { lookups, error: sourceError } = await resolveLookups(supabase, page);
  if (sourceError) return null;

  const last = page.at(-1);
  return {
    rows: lookups.map((row) => ({
      id: row.id,
      text: row.text,
      label: row.label,
      reading: row.label === "單字" ? row.reading_key : "",
      cardIds: cards(row),
      count: row.lookup_count,
      lastLookedUpAt: row.last_looked_up_at,
    })),
    nextCursor:
      last && data.length > PAGE_SIZE
        ? { id: last.id, lastLookedUpAt: last.last_looked_up_at }
        : null,
  };
}

async function resolveLookups<Row extends LookupRow>(supabase: AppClient, data: Row[]) {
  const sourceIds = data
    .filter((row) => row.reading_key === SOURCE_KEY)
    .map((row) => row.lemma_key);
  const { data: sources, error } =
    sourceIds.length > 0
      ? await supabase.from("source").select("id, raw_input").in("id", sourceIds)
      : { data: [], error: null };
  const rawInputs = new Map(sources?.map((source) => [source.id, source.raw_input]));
  const lookups = data.flatMap((row) => {
    const text =
      row.reading_key === SOURCE_KEY ? rawInputs.get(row.lemma_key) : row.lemma_key;
    return text ? [{ ...row, text, label: classifyLookup(row) }] : [];
  });
  return { lookups, error };
}

export async function readSavedMatcher(supabase: AppClient, includeSentences = false) {
  const cards = await selectAll(
    supabase.from("card").select("id, type, lemma, dedupe_key"),
    [{ column: "id" }],
  );
  return cards.error ? null : savedLookupMatcher(cards.data, includeSentences);
}
