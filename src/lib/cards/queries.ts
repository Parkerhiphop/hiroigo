import "server-only";

import { canonicalizeGrammarPattern, normalizeLemma } from "@/lib/cards/dedupe";
import type { CardSource, LibraryCard, LibraryCardDetail } from "@/lib/cards/library";
import {
  CARD_PAGE_SIZE,
  cardSearchFilter,
  quotePostgrestValue,
  type CardSearch,
} from "@/lib/cards/search";
import { cursorFilter, type TriageCursor } from "@/lib/cards/triage-cursor";
import { cardSpokenText } from "@/lib/cards/spoken";
import { isJlptLevel, visibleTags } from "@/lib/cards/tags";
import { buildLookupWeightIndex } from "@/lib/lookup/rank";
import type { InlineTriageCard, TriagePage } from "@/lib/review/inline-triage";
import { templateFor } from "@/lib/review/faces";
import type { Database, Json } from "@/lib/supabase/database.types";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { startOfNextAppDay } from "@/lib/time";

type AppClient = Awaited<ReturnType<typeof createClient>>;
type CardRow = Pick<
  Database["public"]["Tables"]["card"]["Row"],
  | "id"
  | "type"
  | "lemma"
  | "reading"
  | "pattern"
  | "text"
  | "meaning_zh"
  | "source_id"
  | "tags"
  | "jlpt_level"
>;
type ImportBatch = { id: string; filename: string; mapping: Json };

const cardFields =
  "id, type, lemma, reading, pattern, text, meaning_zh, source_id, tags, jlpt_level";
const fieldsWithTriage = `${cardFields}, created_at, card_context(snippet)`;
type TriageRow = CardRow & { created_at: string; card_context: { snippet: string }[] };

function toTriageCard(card: TriageRow): InlineTriageCard {
  return {
    id: card.id,
    front: card.lemma ?? card.pattern ?? card.text ?? "",
    reading: card.reading,
    level: isJlptLevel(card.jlpt_level) ? card.jlpt_level : null,
    meaning: card.meaning_zh,
    example: card.card_context[0]?.snippet ?? null,
  };
}

function toCursor(card: TriageRow): TriageCursor {
  return { createdAt: card.created_at, id: card.id };
}

const manual: CardSource = { value: "manual", label: "手動收藏" };
const analysis: CardSource = { value: "analysis", label: "解析收藏" };

function ankiSource(name: string): CardSource {
  return { value: `anki:${name}`, label: name };
}

function deckNames(batch: ImportBatch): string[] {
  const mapping = batch.mapping;
  const decks =
    mapping && typeof mapping === "object" && !Array.isArray(mapping)
      ? mapping.decks
      : undefined;
  return Array.isArray(decks)
    ? decks.filter((name): name is string => typeof name === "string" && !!name)
    : [];
}

function namesForBatch(batch: ImportBatch) {
  const names = deckNames(batch);
  return names.length ? names : [batch.filename];
}

function cardSources(
  card: CardRow,
  imports: Map<string, ImportBatch[]>,
  knownDecks: string[],
): CardSource[] {
  const batches = imports.get(card.id) ?? [];
  const tagged = card.tags.includes("anki")
    ? knownDecks.filter((name) => card.tags.includes(name))
    : [];
  const names = new Set(tagged);
  for (const batch of batches) {
    const decks = namesForBatch(batch);
    const matching = decks.filter((name) => card.tags.includes(name));
    // The import keeps the existing card's tags when merging a duplicate.
    // A one-deck batch still identifies its deck. In a multi-deck batch
    // without a matching tag, the batch filename is the available provenance.
    for (const name of matching.length
      ? matching
      : decks.length === 1
        ? decks
        : [batch.filename]) {
      names.add(name);
    }
  }
  return names.size
    ? Array.from(names, ankiSource)
    : [card.source_id ? analysis : manual];
}

async function loadBatches(supabase: AppClient) {
  const result = await selectAll(
    supabase.from("import_batch").select("id, filename, mapping").eq("source", "anki"),
    [{ column: "id" }],
  );
  if (result.error) throw result.error;
  return result.data;
}

export async function loadVisibleCardTags(supabase: AppClient, ids: string[]) {
  const [cards, batches] = await Promise.all([
    supabase.from("card").select("id, tags").in("id", ids),
    loadBatches(supabase),
  ]);
  if (cards.error) throw cards.error;
  const decks = batches.flatMap(deckNames);
  return Object.fromEntries(
    cards.data.map(({ id, tags }) => [id, visibleTags(tags, decks)]),
  );
}

async function loadImports(
  supabase: AppClient,
  batches: ImportBatch[],
  cardIds: string[],
) {
  const imports = new Map<string, ImportBatch[]>();
  if (batches.length === 0 || cardIds.length === 0) return imports;
  const byId = new Map(batches.map((batch) => [batch.id, batch]));
  const query = supabase
    .from("anki_import_note")
    .select("card_id, batch_id")
    .in("card_id", cardIds);
  const result = await selectAll(query, [{ column: "anki_guid" }]);
  if (result.error) throw result.error;
  for (const note of result.data) {
    const batch = byId.get(note.batch_id);
    if (!note.card_id || !batch) continue;
    const list = imports.get(note.card_id) ?? [];
    if (!list.some((item) => item.id === batch.id)) list.push(batch);
    imports.set(note.card_id, list);
  }
  return imports;
}

function sourceOptions(batches: ImportBatch[]): CardSource[] {
  const names = new Set(batches.flatMap(deckNames));
  return [
    ...Array.from(names)
      .sort((a, b) => a.localeCompare(b, "ja"))
      .map(ankiSource),
    manual,
    analysis,
  ];
}

function lookupKey(card: CardRow) {
  if (card.type === "grammar") return canonicalizeGrammarPattern(card.pattern ?? "");
  if (card.type === "vocab") return normalizeLemma(card.lemma ?? "");
  return null;
}

async function decorateCards(
  supabase: AppClient,
  cards: CardRow[],
  sourcesFor: (card: CardRow) => CardSource[],
  deckNames: readonly string[],
) {
  if (cards.length === 0) return { cards: [], reviewedIds: new Set<string>() };
  const ids = cards.map((card) => card.id);
  // Split fallback lemma lookups so percent-encoded Japanese keys fit in the request URL.
  const keys = [
    ...new Set(
      cards
        .map(lookupKey)
        .filter((key): key is string => !!key && [...key].length <= 200),
    ),
  ];
  const weightFields =
    "card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at";
  const weightQueries = [
    supabase.from("word_lookup").select(weightFields).in("card_id", ids),
  ];
  for (let start = 0; start < keys.length; start += 4) {
    const values = keys
      .slice(start, start + 4)
      .map(quotePostgrestValue)
      .join(",");
    weightQueries.push(
      supabase
        .from("word_lookup")
        .select(weightFields)
        .filter("lemma_key", "in", `(${values})`),
    );
  }
  const [states, ...lookups] = await Promise.all([
    supabase
      .from("review_state")
      .select("card_id, template, due, reps")
      .in("card_id", ids),
    ...weightQueries.map((query) => selectAll(query, [{ column: "id" }])),
  ]);
  if (states.error) throw states.error;
  const weights = lookups.flatMap(({ data, error }) => {
    if (error) throw error;
    return data.map((row) => ({
      cardId: row.card_id,
      kind: row.kind === "grammar" ? ("grammar" as const) : ("vocab" as const),
      lemmaKey: row.lemma_key,
      readingKey: row.reading_key,
      lookupCount: row.lookup_count,
      lastLookedUpAt: row.last_looked_up_at,
    }));
  });

  const weightFor = buildLookupWeightIndex(weights);
  const decorated = cards.map((card) => {
    const review = states.data.find(
      (state) => state.card_id === card.id && state.template === templateFor(card.type),
    );
    return {
      id: card.id,
      type: card.type,
      front: card.lemma ?? card.pattern ?? card.text ?? "",
      reading: card.reading,
      meaningZh: card.meaning_zh,
      lookupCount: weightFor(card).lookupCount,
      sources: sourcesFor(card),
      tags: visibleTags(card.tags, deckNames),
      jlptLevel: isJlptLevel(card.jlpt_level) ? card.jlpt_level : null,
      due: review?.due ?? null,
      hasReviewState: !!review,
      reviewCount: review?.reps ?? 0,
    };
  });
  return {
    cards: decorated,
    reviewedIds: new Set(states.data.map(({ card_id }) => card_id)),
  };
}

type CardFilterQuery<T> = {
  eq(column: "type", value: CardSearch["type"] & string): T;
  eq(column: "jlpt_level", value: number): T;
  not(column: string, operator: string, value: unknown): T;
  is(column: "source_id", value: null): T;
  filter(column: string, operator: string, value: unknown): T;
  or(filters: string): T;
};

/** The card list's search filters, shared by the page query and "select all matching". */
function withCardFilters<T extends CardFilterQuery<T>>(
  query: T,
  search: CardSearch,
  cursor?: TriageCursor | null,
): T {
  let next = query;
  if (search.type) next = next.eq("type", search.type);
  if (search.level) next = next.eq("jlpt_level", search.level);
  if (search.tag)
    next = next.filter("tags", "cs", `{${quotePostgrestValue(search.tag)}}`);

  if (search.source === "manual" || search.source === "analysis") {
    next = next.not("tags", "cs", "{anki}");
    next =
      search.source === "manual"
        ? next.is("source_id", null)
        : next.not("source_id", "is", null);
  } else if (search.source) {
    const deck = quotePostgrestValue(search.source.slice(5));
    next = next.filter("tags", "cs", `{anki,${deck}}`);
  }

  const filter = cardSearchFilter(search.q);
  if (!cursor) return filter ? next.or(filter) : next;
  const boundary = cursorFilter(cursor);
  // Group the two OR expressions explicitly so the cursor cannot broaden the search.
  return next.or(filter ? `and(or(${filter}),or(${boundary}))` : boundary);
}

/** Every card ID matching the list filters, for bulk tagging. */
export async function matchingCardIds(search: CardSearch): Promise<string[]> {
  const supabase = await createClient();
  const result = await selectAll(
    withCardFilters(supabase.from("card").select("id"), search),
    [{ column: "id" }],
  );
  if (result.error) throw result.error;
  return result.data.map(({ id }) => id);
}

export type TagSummary = {
  tag: string;
  cardCount: number;
  dueCount: number;
};

/** Visible tags, most recently used first. */
export async function loadTagSummary(dueBefore: Date): Promise<TagSummary[]> {
  const supabase = await createClient();
  const [{ data, error }, batches] = await Promise.all([
    supabase.rpc("card_tag_summary", { p_due_before: dueBefore.toISOString() }),
    loadBatches(supabase),
  ]);
  if (error) throw error;
  const decks = batches.flatMap(deckNames);
  return (data ?? [])
    .filter(({ tag }) => visibleTags([tag], decks).length === 1)
    .map((row) => ({ tag: row.tag, cardCount: row.card_count, dueCount: row.due_count }));
}

export type LevelSummary = { level: number; cardCount: number; dueCount: number };

export async function loadLevelSummary(dueBefore: Date): Promise<LevelSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("card_level_summary", {
    p_due_before: dueBefore.toISOString(),
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    level: row.jlpt_level,
    cardCount: row.card_count,
    dueCount: row.due_count,
  }));
}

export async function listTriageCards(
  supabase: AppClient,
  search: CardSearch,
  cursor: TriageCursor | null,
  first: boolean,
  limit: number,
): Promise<TriagePage> {
  const { data, count, error } = await withCardFilters(
    supabase
      .from("card")
      .select(`${fieldsWithTriage}, review_state()`, {
        count: first ? "exact" : undefined,
      })
      .is("review_state", null),
    search,
    cursor,
  )
    .order("created_at", { ascending: false })
    .order("id")
    .order("created_at", { referencedTable: "card_context" })
    .order("id", { referencedTable: "card_context" })
    .limit(1, { referencedTable: "card_context" })
    .limit(limit + 1)
    .overrideTypes<TriageRow[], { merge: false }>();
  if (error) throw error;
  return {
    cards: data.slice(0, limit).map(toTriageCard),
    cursor: data.length > limit ? toCursor(data[limit - 1]) : null,
    total: count,
  };
}

export async function listCards(search: CardSearch): Promise<{
  cards: LibraryCard[];
  triageSeed: Pick<TriagePage, "cards" | "cursor"> | null;
  count: number;
  sources: CardSource[];
  tags: TagSummary[];
  error: string | null;
}> {
  try {
    const supabase = await createClient();
    const offset = (search.page - 1) * CARD_PAGE_SIZE;
    const query = withCardFilters(
      supabase
        .from("card")
        .select(fieldsWithTriage, { count: "exact" })
        .order("created_at", { referencedTable: "card_context" })
        .order("id", { referencedTable: "card_context" })
        .limit(1, { referencedTable: "card_context" }),
      search,
    );
    const [result, batches, tags] = await Promise.all([
      query
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + CARD_PAGE_SIZE - 1)
        .overrideTypes<TriageRow[], { merge: false }>(),
      loadBatches(supabase),
      loadTagSummary(startOfNextAppDay(new Date())),
    ]);
    if (result.error && result.status !== 416) throw result.error;
    let count = result.count ?? 0;
    if (result.status === 416) {
      // PostgREST rejects offsets beyond the last row and the client drops the count.
      const first = await query.range(0, 0);
      if (first.error) throw first.error;
      count = first.count ?? 0;
    }

    const rows = result.data ?? [];
    const imports = await loadImports(
      supabase,
      batches,
      rows.map(({ id }) => id),
    );
    const knownDecks = Array.from(new Set(batches.flatMap(deckNames)));
    const { cards, reviewedIds } = await decorateCards(
      supabase,
      rows,
      (card) => cardSources(card, imports, knownDecks),
      knownDecks,
    );
    const sources = sourceOptions(batches);
    if (
      search.source?.startsWith("anki:") &&
      !sources.some(({ value }) => value === search.source)
    ) {
      sources.unshift(ankiSource(search.source.slice(5)));
    }
    const last = rows.at(-1);
    const triageSeed =
      search.page === 1
        ? {
            cards: rows.filter(({ id }) => !reviewedIds.has(id)).map(toTriageCard),
            cursor: last ? toCursor(last) : null,
          }
        : null;
    return { cards, triageSeed, count, sources, tags, error: null };
  } catch {
    return {
      cards: [],
      triageSeed: null,
      count: 0,
      sources: [manual, analysis],
      tags: [],
      error: "卡片沒有載入成功。",
    };
  }
}

export async function getCardDetail(id: string): Promise<LibraryCardDetail | null> {
  const supabase = await createClient();
  const { data: card, error } = await supabase
    .from("card")
    .select(`${cardFields}, audio_clip_id, notes`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!card) return null;

  const [batches, contexts] = await Promise.all([
    loadBatches(supabase),
    selectAll(
      supabase
        .from("card_context")
        .select("id, audio_clip_id, snippet, translation, note")
        .eq("card_id", id),
      [{ column: "created_at" }, { column: "id" }],
    ),
  ]);
  if (contexts.error) throw contexts.error;
  const imports = await loadImports(supabase, batches, [id]);
  const decks = batches.flatMap(deckNames);
  const {
    cards: [entry],
  } = await decorateCards(
    supabase,
    [card],
    (row) => cardSources(row, imports, decks),
    decks,
  );
  return {
    ...entry,
    spoken: cardSpokenText(card),
    audioClipId: card.audio_clip_id,
    notes: card.notes,
    contexts: contexts.data,
  };
}
