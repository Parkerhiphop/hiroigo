import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import { selectAll } from "../supabase/select-all.ts";
import {
  CARD_LOOKUP_COLUMNS,
  LOOKUP_WEIGHT_COLUMNS,
  type LookupIndex,
  type LookupVersions,
} from "./index-payload.ts";

type Client = SupabaseClient<Database>;

export async function readLookupVersions(
  client: Client,
  userId: string,
): Promise<LookupVersions> {
  const [cards, lookups] = await Promise.all([
    client
      .from("card")
      .select("updated_at", { count: "exact" })
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1),
    client
      .from("word_lookup")
      .select("last_looked_up_at", { count: "exact" })
      .eq("user_id", userId)
      .order("last_looked_up_at", { ascending: false })
      .limit(1),
  ]);
  if (cards.error || lookups.error || cards.count === null || lookups.count === null)
    throw new Error("Lookup version failed.");
  return {
    cards: { count: cards.count, latest: cards.data[0]?.updated_at ?? null },
    lookups: { count: lookups.count, latest: lookups.data[0]?.last_looked_up_at ?? null },
  };
}

export async function readLookupIndex(
  client: Client,
  userId: string,
): Promise<LookupIndex> {
  const versions = await readLookupVersions(client, userId);
  const [cards, lookups] = await Promise.all([
    selectAll(client.from("card").select(CARD_LOOKUP_COLUMNS).eq("user_id", userId), [
      { column: "id" },
    ]),
    selectAll(
      client.from("word_lookup").select(LOOKUP_WEIGHT_COLUMNS).eq("user_id", userId),
      [{ column: "id" }],
    ),
  ]);
  if (cards.error || lookups.error) throw new Error("Lookup index failed.");
  return { cards: cards.data, lookups: lookups.data, versions };
}

export async function readCardPatch(
  client: Client,
  cardId: string,
  userId: string,
  lemmaKey?: string,
  kind?: string,
) {
  const { data: card } = await client
    .from("card")
    .select(CARD_LOOKUP_COLUMNS)
    .eq("id", cardId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!card) return undefined;
  const [linked, keyed] = await Promise.all([
    client.from("word_lookup").select(LOOKUP_WEIGHT_COLUMNS).eq("card_id", cardId),
    lemmaKey && kind
      ? client
          .from("word_lookup")
          .select(LOOKUP_WEIGHT_COLUMNS)
          .eq("kind", kind)
          .eq("lemma_key", lemmaKey)
      : Promise.resolve({ data: [] }),
  ]);
  return {
    userId,
    cards: [card],
    lookups: [...(linked.data ?? []), ...(keyed.data ?? [])],
  };
}
