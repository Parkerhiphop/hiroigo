import "server-only";

import { normalizeReading } from "@/lib/cards/dedupe";
import { dictionarySensesSchema } from "@/lib/dictionary/enrich";
import { rankDictionaryMatches, type DictionaryMatch } from "@/lib/dictionary/lookup";
import type { Database } from "@/lib/supabase/database.types";
import { selectAll } from "@/lib/supabase/select-all";
import type { createClient } from "@/lib/supabase/server";

export const DICTIONARY_COLUMNS = "id, jmdict_seq, kanji, kana, common, senses";

type AppClient = Awaited<ReturnType<typeof createClient>>;
type Entry = Database["public"]["Tables"]["dict_entry"]["Row"];

export function dictionaryHeadword(entry: Entry, query: string, preferredReading = "") {
  const reading =
    (preferredReading
      ? entry.kana.find((kana) => normalizeReading(kana) === preferredReading)
      : undefined) ??
    entry.kana.find((kana) => normalizeReading(kana) === normalizeReading(query)) ??
    entry.kana[0] ??
    "";
  const writing =
    entry.kanji.find((kanji) => kanji === query) ?? entry.kanji[0] ?? reading;
  return { writing, reading };
}

function dictionaryMatch(
  entry: Entry,
  query: string,
  preferredReading?: string,
): DictionaryMatch | null {
  const senses = dictionarySensesSchema.safeParse(entry.senses);
  if (!senses.success) return null;
  const first = senses.data[0];
  return {
    id: entry.id,
    ...dictionaryHeadword(entry, query, preferredReading),
    pos: first.pos,
    gloss: first.gloss.join("; "),
    common: entry.common,
  };
}

// Quoted PostgreSQL array elements keep punctuation inside a search term.
export function dictionaryArray(terms: readonly string[]): string {
  return `{${terms.map((term) => JSON.stringify(term)).join(",")}}`;
}

export async function searchDictionary(supabase: AppClient, query: string) {
  const exact = query.normalize("NFKC");
  const matching = (field: "kanji" | "kana", term: string) =>
    supabase
      .from("dict_entry")
      .select(DICTIONARY_COLUMNS)
      .contains(field, dictionaryArray([term]))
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
    .map((entry) => dictionaryMatch(entry, exact))
    .filter((entry) => entry !== null);
}

const MAX_SENTENCE_LEMMAS = 30;

export async function searchSentenceDictionary(
  supabase: AppClient,
  spans: readonly { lemma: string; surface: string; reading: string }[],
): Promise<(DictionaryMatch | null)[]> {
  const queries = spans.map((span) => span.lemma.normalize("NFKC"));
  const lemmas = new Set([...new Set(queries)].slice(0, MAX_SENTENCE_LEMMAS));
  if (!lemmas.size) return [];
  const kana = new Set(lemmas);
  for (const lemma of lemmas) kana.add(normalizeReading(lemma));
  const { data, error } = await selectAll(
    supabase
      .from("dict_entry")
      .select(DICTIONARY_COLUMNS)
      .or(
        `kanji.ov.${dictionaryArray([...lemmas])},kana.ov.${dictionaryArray([...kana])}`,
      ),
    [{ column: "id" }],
  );
  if (error) throw new Error("Dictionary lookup failed.");

  return spans.map((span, index) => {
    const query = queries[index];
    if (!lemmas.has(query)) return null;
    const hiragana = normalizeReading(query);
    const entries = data.filter(
      (entry) =>
        entry.kanji.includes(query) ||
        entry.kana.includes(query) ||
        entry.kana.includes(hiragana),
    );
    const preferredReading =
      span.surface === span.lemma ? normalizeReading(span.reading) : "";
    for (const entry of rankDictionaryMatches(entries, query, preferredReading)) {
      const match = dictionaryMatch(entry, query, preferredReading);
      if (match) return match;
    }
    return null;
  });
}
