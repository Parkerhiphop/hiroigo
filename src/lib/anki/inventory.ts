import type { DatabaseSync } from "node:sqlite";
import { cleanField, inspectField, soundReferences } from "./clean.ts";
import {
  GRAMMAR_TYPE,
  PAIRED_DECK,
  VOCAB_TYPES,
  lines,
  mapNote,
  previewDedupe,
} from "./mapping.ts";
import type { AnkiPackage } from "./package.ts";
import { protobufFields } from "./protobuf.ts";

type FieldCounts = Record<keyof ReturnType<typeof inspectField>, number>;
type NoteType = { name: string; fields: string[]; templates: number; cloze?: boolean };
type Deck = { id: number; name: string; preset?: number; retention?: number };
type Preset = {
  id: number;
  name: string;
  weights: Partial<Record<number, number[]>>;
  retention?: number;
};
export type Col = {
  crt: number;
  ver: number;
  conf: string;
  models: string;
  decks: string;
  dconf: string;
};

type Metric = { count: number; min: number; max: number; sum: number; nonzero: number };

export function metric(): Metric {
  return { count: 0, min: Infinity, max: -Infinity, sum: 0, nonzero: 0 };
}

function observe(stats: Metric, n: number) {
  stats.count++;
  stats.min = Math.min(stats.min, n);
  stats.max = Math.max(stats.max, n);
  stats.sum += n;
  if (n !== 0) stats.nonzero++;
}

export function combineMetrics(values: Metric[]): Metric {
  return {
    count: values.reduce((total, value) => total + value.count, 0),
    min: Math.min(...values.map((value) => value.min)),
    max: Math.max(...values.map((value) => value.max)),
    sum: values.reduce((total, value) => total + value.sum, 0),
    nonzero: values.reduce((total, value) => total + value.nonzero, 0),
  };
}

export function increment<K>(counts: Map<K, number>, key: K, amount = 1) {
  counts.set(key, (counts.get(key) ?? 0) + amount);
}

function rows<T>(db: DatabaseSync, query: string): Iterable<T> {
  return db.prepare(query).iterate() as unknown as Iterable<T>;
}

function hasTable(db: DatabaseSync, name: string) {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name),
  );
}

function json(value: string) {
  return JSON.parse(value || "{}");
}

export function readNoteTypes(db: DatabaseSync, col: Col) {
  const types = new Map<number, NoteType>();
  if (!hasTable(db, "notetypes")) {
    const models: Record<
      string,
      {
        name: string;
        type?: number;
        flds: { name: string; ord: number }[];
        tmpls: unknown[];
      }
    > = json(col.models);
    for (const [id, model] of Object.entries(models)) {
      const fields = model.flds
        .toSorted((a, b) => a.ord - b.ord)
        .map((field) => field.name);
      types.set(Number(id), {
        name: model.name,
        fields,
        templates: model.tmpls.length,
        cloze: model.type === 1,
      });
    }
    return types;
  }

  // Only sort/group numeric IDs and ordinals. Stock SQLite lacks Anki's unicase collation.
  for (const { id, name, config } of rows<{
    id: number;
    name: string;
    config: Uint8Array;
  }>(
    db,
    db
      .prepare("PRAGMA table_info(notetypes)")
      .all()
      .some((column) => column.name === "config")
      ? "SELECT id, name, config FROM notetypes ORDER BY id"
      : "SELECT id, name, X'' AS config FROM notetypes ORDER BY id",
  )) {
    types.set(id, {
      name,
      fields: [],
      templates: 0,
      cloze: [...protobufFields(Buffer.from(config))].some(
        (field) => field.number === 1 && field.wire === 0 && field.value === 1,
      ),
    });
  }
  for (const { ntid, name } of rows<{ ntid: number; name: string }>(
    db,
    "SELECT ntid, name FROM fields ORDER BY ntid, ord",
  )) {
    types.get(ntid)?.fields.push(name);
  }
  for (const { ntid, count } of rows<{ ntid: number; count: number }>(
    db,
    "SELECT ntid, count(*) AS count FROM templates GROUP BY ntid",
  )) {
    const type = types.get(ntid);
    if (type) type.templates = count;
  }
  return types;
}

export function readDeckOptions(db: DatabaseSync, col: Col) {
  if (!hasTable(db, "deck_config")) {
    const decks: Record<string, { name: string; conf?: number }> = json(col.decks);
    const presets: Record<
      string,
      {
        name: string;
        fsrsWeights?: number[];
        fsrsParams5?: number[];
        fsrsParams6?: number[];
        desiredRetention?: number;
      }
    > = json(col.dconf);
    const conf: { fsrs?: boolean; creationOffset?: number } = json(col.conf);
    return {
      fsrs: conf.fsrs,
      creationOffset: conf.creationOffset,
      decks: Object.entries(decks).map(([id, deck]): Deck => ({
        id: Number(id),
        name: deck.name,
        preset: deck.conf,
      })),
      presets: Object.entries(presets).map(([id, preset]): Preset => ({
        id: Number(id),
        name: preset.name,
        retention: preset.desiredRetention,
        weights: { 4: preset.fsrsWeights, 5: preset.fsrsParams5, 6: preset.fsrsParams6 },
      })),
    };
  }

  const config = new Map<string, unknown>();
  for (const row of rows<{ name: string; value: string }>(
    db,
    "SELECT key AS name, CAST(val AS TEXT) AS value FROM config WHERE key COLLATE BINARY IN ('fsrs', 'creationOffset')",
  )) {
    config.set(row.name, json(row.value));
  }

  const decks: Deck[] = [];
  for (const row of rows<{ id: number; name: string; kind: Uint8Array }>(
    db,
    "SELECT id, name, kind FROM decks ORDER BY id",
  )) {
    const deck: Deck = { id: row.id, name: row.name.replaceAll("\x1f", "::") };
    const normal = [...protobufFields(Buffer.from(row.kind))].find(
      (field) => field.number === 1,
    );
    if (normal && Buffer.isBuffer(normal.value)) {
      for (const field of protobufFields(normal.value)) {
        if (field.number === 1 && field.wire === 0) deck.preset = field.value;
        if (field.number === 10 && field.wire === 5 && Buffer.isBuffer(field.value)) {
          deck.retention = field.value.readFloatLE();
        }
      }
    }
    decks.push(deck);
  }

  const presets: Preset[] = [];
  const fsrsFields = new Map([
    [3, 4],
    [5, 5],
    [6, 6],
  ]);
  for (const row of rows<{ id: number; name: string; config: Uint8Array }>(
    db,
    "SELECT id, name, config FROM deck_config ORDER BY id",
  )) {
    const preset: Preset = { id: row.id, name: row.name, weights: {} };
    for (const field of protobufFields(Buffer.from(row.config))) {
      if (!Buffer.isBuffer(field.value)) continue;
      const version = fsrsFields.get(field.number);
      if (version && (field.wire === 2 || field.wire === 5)) {
        if (field.value.length % 4 !== 0) throw new Error("Invalid Anki FSRS weights");
        const weights = (preset.weights[version] ??= []);
        for (let i = 0; i < field.value.length; i += 4)
          weights.push(field.value.readFloatLE(i));
      }
      if (field.number === 37 && field.wire === 5)
        preset.retention = field.value.readFloatLE();
    }
    presets.push(preset);
  }
  const fsrs = config.get("fsrs");
  const creationOffset = config.get("creationOffset");
  return {
    fsrs: typeof fsrs === "boolean" ? fsrs : undefined,
    creationOffset: typeof creationOffset === "number" ? creationOffset : undefined,
    decks,
    presets,
  };
}

export function emptyFieldCounts(): FieldCounts {
  return { sound: 0, image: 0, html: 0, furigana: 0, cloze: 0, empty: 0 };
}

export function newTypeInventory(type: NoteType) {
  return {
    ...type,
    notes: 0,
    cards: 0,
    fieldsStats: type.fields.map(emptyFieldCounts),
    missingReading: 0,
    examples: 0,
    translationCandidates: 0,
    sample: undefined as string[] | undefined,
  };
}

export type TypeInventory = ReturnType<typeof newTypeInventory>;

function countExamples(
  type: TypeInventory,
  deck: string,
  fields: Record<string, string>,
) {
  if (type.name === GRAMMAR_TYPE) {
    if (!cleanField(fields["日文"] ?? "").text) return;
    type.examples++;
    if (cleanField(fields["中文"] ?? "").text) type.translationCandidates++;
    return;
  }
  if (!VOCAB_TYPES.includes(type.name)) return;
  const readingLines = lines(cleanField(fields.Reading ?? "").text);
  const meaningLines = lines(cleanField(fields.Meaning ?? "").text);
  const headLines = deck === PAIRED_DECK ? 2 : 1;
  if (readingLines.length <= headLines) return;
  type.examples++;
  if (
    meaningLines.length > headLines ||
    (deck === PAIRED_DECK && /(?:例\s*[:：]|\s\/\s)/.test(fields.Meaning ?? ""))
  ) {
    type.translationCandidates++;
  }
}

function shortField(value: string) {
  const clean = cleanField(value);
  const excerpt = [...clean.text.replace(/\s+/g, " ")];
  return (
    excerpt.slice(0, 36).join("") +
    (excerpt.length > 36 ? "…" : "") +
    (clean.sounds.length ? " ♪" : "")
  );
}

function inspectNotes(
  db: DatabaseSync,
  col: Col,
  packageName: string,
  decks: Deck[],
  mediaNames: Set<string>,
) {
  const deckNames = new Map(decks.map(({ id, name }) => [id, name.split("::")[0]]));
  const noteDecks = new Map<number, string>();
  for (const { nid, did, odid } of rows<{ nid: number; did: number; odid: number }>(
    db,
    "SELECT nid, did, odid FROM cards ORDER BY nid, ord, id",
  )) {
    const name = deckNames.get(odid || did);
    if (name && !noteDecks.has(nid)) noteDecks.set(nid, name);
  }

  const types = new Map<number, TypeInventory>();
  for (const [id, type] of readNoteTypes(db, col)) types.set(id, newTypeInventory(type));

  const missingMedia = new Map<string, number>();
  let soundCount = 0;
  let paired = 0;
  const mappings = [];
  const noteTypes = new Map<number, TypeInventory>();
  for (const { id, mid, flds } of rows<{ id: number; mid: number; flds: string }>(
    db,
    "SELECT id, mid, flds FROM notes ORDER BY id",
  )) {
    const values = flds.split("\x1f");
    if (!types.has(mid)) {
      types.set(
        mid,
        newTypeInventory({
          name: `未知筆記類型 (${mid})`,
          fields: values.map((_, index) => `#${index + 1}`),
          templates: 0,
        }),
      );
    }
    const type = types.get(mid)!;
    noteTypes.set(id, type);
    type.notes++;
    const fields = Object.fromEntries(
      type.fields.map((field, index) => [field, values[index] ?? ""]),
    );
    for (const [index, counts] of type.fieldsStats.entries()) {
      const flags = inspectField(values[index] ?? "");
      for (const flag of Object.keys(flags) as (keyof FieldCounts)[]) {
        if (flags[flag]) counts[flag]++;
      }
    }
    for (const value of values) {
      for (const name of soundReferences(value)) {
        soundCount++;
        if (!mediaNames.has(name)) increment(missingMedia, name);
      }
    }
    const deck = noteDecks.get(id) ?? packageName;
    const mapping = mapNote(deck, type.name, fields);
    mappings.push(mapping);
    if (mapping.paired) paired++;
    if ("error" in mapping && mapping.error === "reading") type.missingReading++;
    countExamples(type, deck, fields);
    type.sample ??= type.fields.map((_, index) => shortField(values[index] ?? ""));
  }
  return {
    types: [...types.values()],
    noteTypes,
    missingMedia,
    soundCount,
    mappings,
    paired,
  };
}

function inspectCards(db: DatabaseSync, noteTypes: Map<number, TypeInventory>) {
  const ids = new Set<number>();
  const perDeck = new Map<number, number>();
  const types = new Map<number, number>();
  const queues = new Map<number, number>();
  const due = new Map<number, Metric>();
  const reps = metric();
  const lapses = metric();
  const difficulty = metric();
  const stability = metric();
  const decay = metric();
  let memory = 0;
  let allMemoryFields = 0;
  let outOfScale = 0;
  let aboveOne = 0;
  let filtered = 0;

  // Older card data may be plain text. Normalize it before checking JSON numbers.
  const memoryField = (key: string) => {
    const data = "CASE WHEN json_valid(data) THEN data ELSE '{}' END";
    return `CASE WHEN json_type(${data}, '$.${key}') IN ('integer', 'real')
      THEN json_extract(data, '$.${key}') END AS ${key}`;
  };
  const query = `SELECT id, nid, did, odid, type, queue, due, reps, lapses,
    ${["s", "d", "decay"].map(memoryField).join(",\n    ")}
    FROM cards`;
  for (const card of rows<{
    id: number;
    nid: number;
    did: number;
    odid: number;
    type: number;
    queue: number;
    due: number;
    reps: number;
    lapses: number;
    s: number | null;
    d: number | null;
    decay: number | null;
  }>(db, query)) {
    ids.add(card.id);
    if (card.odid) filtered++;
    increment(perDeck, card.did);
    const noteType = noteTypes.get(card.nid);
    if (noteType) noteType.cards++;
    increment(types, card.type);
    increment(queues, card.queue);
    const range = due.get(card.queue) ?? metric();
    observe(range, card.due);
    due.set(card.queue, range);
    observe(reps, card.reps);
    observe(lapses, card.lapses);
    const hasS = typeof card.s === "number" && Number.isFinite(card.s);
    const hasD = typeof card.d === "number" && Number.isFinite(card.d);
    const hasDecay = typeof card.decay === "number" && Number.isFinite(card.decay);
    if (hasS) observe(stability, card.s!);
    if (hasD) {
      observe(difficulty, card.d!);
      if (card.d! > 1) aboveOne++;
      if (card.d! < 1 || card.d! > 10) outOfScale++;
    }
    if (hasDecay) observe(decay, card.decay!);
    if (hasS && hasD) {
      memory++;
      if (hasDecay) allMemoryFields++;
    }
  }
  return {
    ids,
    perDeck,
    types,
    queues,
    due,
    reps,
    lapses,
    stability,
    difficulty,
    decay,
    memory,
    allMemoryFields,
    aboveOne,
    outOfScale,
    filtered,
  };
}

function inspectLogs(db: DatabaseSync, cardIds: Set<number>) {
  const currentCards = new Set<number>();
  const missingCards = new Set<number>();
  const ease = new Map<number, number>();
  const types = new Map<number, number>();
  const dates = metric();
  let orphanLogs = 0;
  for (const log of rows<{ id: number; cid: number; ease: number; type: number }>(
    db,
    "SELECT id, cid, ease, type FROM revlog",
  )) {
    observe(dates, log.id);
    increment(ease, log.ease);
    increment(types, log.type);
    if (cardIds.has(log.cid)) currentCards.add(log.cid);
    else {
      missingCards.add(log.cid);
      orphanLogs++;
    }
  }
  return {
    dates,
    ease,
    types,
    currentCards: currentCards.size,
    missingCards: missingCards.size,
    orphanLogs,
  };
}

export function inventory(pkg: AnkiPackage, name: string, seen: Set<string>) {
  const { db, media, version } = pkg;
  const col = db
    .prepare("SELECT crt, ver, conf, models, decks, dconf FROM col")
    .get() as Col;
  const options = readDeckOptions(db, col);
  const notes = inspectNotes(
    db,
    col,
    name,
    options.decks,
    new Set(media.map((file) => file.name)),
  );
  const cards = inspectCards(db, notes.noteTypes);
  const logs = inspectLogs(db, cards.ids);
  const extensions = new Map<string, number>();
  let bytes = 0;
  let unknownSizes = 0;
  for (const file of media) {
    increment(extensions, file.extension);
    if (file.size === null) unknownSizes++;
    else bytes += file.size;
  }
  const dedupe = previewDedupe(notes.mappings, seen);

  return {
    name,
    version,
    schema: col.ver,
    crt: col.crt,
    options,
    dedupe,
    notes: notes.noteTypes.size,
    paired: notes.paired,
    types: notes.types,
    cards,
    logs,
    media: {
      count: media.length,
      extensions,
      bytes,
      unknownSizes,
      missing: notes.missingMedia,
      references: notes.soundCount,
    },
  };
}

export type Inventory = ReturnType<typeof inventory>;
