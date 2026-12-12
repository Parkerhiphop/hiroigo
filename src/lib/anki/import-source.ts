import type { DatabaseSync } from "node:sqlite";
import { readDeckOptions, readNoteTypes, type Col } from "./inventory.ts";
import type { ImportNote } from "./import-plan.ts";

export function readImportSource(db: DatabaseSync, fallbackDeck: string) {
  const col = db
    .prepare("SELECT crt, ver, conf, models, decks, dconf FROM col")
    .get() as Col;
  const types = readNoteTypes(db, col);
  const decks = new Map(readDeckOptions(db, col).decks.map(({ id, name }) => [id, name]));
  const decksByNote = new Map<number, Set<string>>();
  const usedDecks = new Set<string>();
  let suspended = 0;
  let buried = 0;
  for (const row of db
    .prepare("SELECT nid, did, odid, queue FROM cards ORDER BY nid, ord, id")
    .iterate()) {
    const nid = Number(row.nid);
    const deck = decks.get(Number(row.odid) || Number(row.did)) ?? fallbackDeck;
    const names = decksByNote.get(nid) ?? new Set();
    names.add(deck);
    usedDecks.add(deck);
    decksByNote.set(nid, names);
    if (row.queue === -1) suspended++;
    if (row.queue === -2 || row.queue === -3) buried++;
  }
  const notes: ImportNote[] = [];
  for (const row of db
    .prepare("SELECT id, guid, mid, flds, tags FROM notes ORDER BY id")
    .iterate()) {
    const id = Number(row.id);
    const type = types.get(Number(row.mid));
    const noteDecks = [...(decksByNote.get(id) ?? [fallbackDeck])];
    const values = String(row.flds).split("\x1f");
    for (const deck of noteDecks) usedDecks.add(deck);
    notes.push({
      id,
      guid: String(row.guid),
      type: type?.name ?? "",
      cloze: type?.cloze,
      deck: noteDecks[0].split("::")[0],
      decks: noteDecks,
      tags: String(row.tags).trim().split(/\s+/u).filter(Boolean),
      fields: Object.fromEntries(
        (type?.fields ?? []).map((field, index) => [field, values[index] ?? ""]),
      ),
    });
  }
  const revlog = Number(db.prepare("SELECT count(*) AS total FROM revlog").get()?.total);
  return { notes, decks: [...usedDecks], suspended, buried, revlog };
}
