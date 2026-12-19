import type { Database } from "../supabase/database.types.ts";

export const CARD_LOOKUP_COLUMNS = "id, type, lemma, reading, pattern, text, meaning_zh";
export const LOOKUP_WEIGHT_COLUMNS =
  "card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at";
export type IndexCard = Pick<
  Database["public"]["Tables"]["card"]["Row"],
  "id" | "type" | "lemma" | "reading" | "pattern" | "text" | "meaning_zh"
>;
export type IndexWeight = Pick<
  Database["public"]["Tables"]["word_lookup"]["Row"],
  "card_id" | "kind" | "lemma_key" | "reading_key" | "lookup_count" | "last_looked_up_at"
>;
export type Version = { count: number; latest: string | null };
export type LookupVersions = { cards: Version; lookups: Version };
export type LookupIndex = {
  cards: IndexCard[];
  lookups: IndexWeight[];
  versions: LookupVersions;
};
export type LookupPatch = {
  userId?: string;
  cards?: IndexCard[];
  lookups?: IndexWeight[];
};
