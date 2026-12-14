import "server-only";

import { normalizeReading } from "@/lib/cards/dedupe";
import { dictionarySensesSchema } from "@/lib/dictionary/enrich";
import { rankDictionaryMatches, type DictionaryMatch } from "@/lib/dictionary/lookup";
import type { Database } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";

export const DICTIONARY_COLUMNS = "id, jmdict_seq, kanji, kana, common, senses";

type AppClient = Awaited<ReturnType<typeof createClient>>;
type Entry = Database["public"]["Tables"]["dict_entry"]["Row"];

export function dictionaryHeadword(entry: Entry, query: string) {
  const reading =
    entry.kana.find((kana) => normalizeReading(kana) === normalizeReading(query)) ??
    entry.kana[0] ??
    "";
  const writing =
    entry.kanji.find((kanji) => kanji === query) ?? entry.kanji[0] ?? reading;
  return { writing, reading };
}

export async function searchDictionary(supabase: AppClient, query: string) {
  const exact = query.normalize("NFKC");
  // Quoted PostgreSQL array elements keep punctuation inside the search term.
  const matching = (field: "kanji" | "kana", term: string) =>
    supabase
      .from("dict_entry")
      .select(DICTIONARY_COLUMNS)
      .contains(field, `{${JSON.stringify(term)}}`)
      .order("common", { ascending: false })
      .order("jmdict_seq")
      .limit(5);

  const hiragana = normalizeReading(exact);
  const responses = await Promise.all([
    matching("kanji", exact),
    matching("kana", exact),
    ...(hiragana !== exact ? [matching("kana", hiragana)] : []),
  ]);
  if (responses.some((result) => result.error))
    throw new Error("Dictionary lookup failed.");
  const entries = new Map(
    responses.flatMap(({ data }) => data ?? []).map((row) => [row.id, row]),
  );
  return rankDictionaryMatches([...entries.values()], exact)
    .slice(0, 5)
    .flatMap((entry): DictionaryMatch[] => {
      const senses = dictionarySensesSchema.safeParse(entry.senses);
      if (!senses.success) return [];
      const first = senses.data[0];
      return [
        {
          id: entry.id,
          ...dictionaryHeadword(entry, exact),
          pos: first.pos,
          gloss: first.gloss.join("; "),
          common: entry.common,
        },
      ];
    });
}
