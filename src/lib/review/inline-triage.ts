import type { TriageCursor } from "@/lib/cards/triage-cursor";
import type { JlptLevel } from "@/lib/cards/tags";
import type { TriageRating } from "@/lib/review/triage";

export type InlineTriageCard = {
  id: string;
  front: string;
  reading: string | null;
  level: JlptLevel | null;
  meaning: string | null;
  example: string | null;
};

export type TriagePage = {
  cards: InlineTriageCard[];
  cursor: TriageCursor | null;
  total: number | null;
};

export type TriageAnswer = { logId: string; reviewedAt: string; rating: TriageRating };
export type TriageOperation =
  | ({ kind: "rate"; cardId: string } & TriageAnswer)
  | { kind: "undo"; cardId: string; logId: string };

export type TriageEntry = {
  confirmed: TriageAnswer | null;
  pending: TriageOperation[];
  error: string | null;
};

export const NEW_TRIAGE_ENTRY: TriageEntry = {
  confirmed: null,
  pending: [],
  error: null,
};

function applyOperation(answer: TriageAnswer | null, operation: TriageOperation) {
  if (operation.kind === "rate") return operation;
  return answer?.logId === operation.logId ? null : answer;
}

export function visibleRating(entry: TriageEntry) {
  return entry.pending.reduce(applyOperation, entry.confirmed);
}

export function planTriage(cardId: string, entry: TriageEntry, answer: TriageAnswer) {
  const previous = visibleRating(entry);
  const operations: TriageOperation[] = [];
  if (previous) operations.push({ kind: "undo", cardId, logId: previous.logId });
  if (previous?.rating !== answer.rating)
    operations.push({ kind: "rate", cardId, ...answer });
  return {
    operations,
    entry: { ...entry, pending: [...entry.pending, ...operations], error: null },
  };
}

export function settleTriage(
  entry: TriageEntry,
  operation: TriageOperation,
  error: string | null,
): TriageEntry {
  return {
    // A refused undo means newer review progress exists. The old answer no
    // longer represents this round's editable selection.
    confirmed:
      error && operation.kind === "rate"
        ? entry.confirmed
        : applyOperation(entry.confirmed, operation),
    pending: entry.pending.filter((pending) => pending !== operation),
    error: error ?? (operation.kind === "rate" ? null : entry.error),
  };
}

/** Holds optimistic and confirmed answers for the lifetime of the page. */
export function createTriageEntries() {
  const empty: ReadonlyMap<string, TriageEntry> = new Map();
  let snapshot = empty;
  const listeners = new Set<() => void>();

  function update(cardId: string, entry: TriageEntry) {
    snapshot = new Map(snapshot).set(cardId, entry);
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => empty,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    rate(cardId: string, answer: TriageAnswer) {
      const { entry, operations } = planTriage(
        cardId,
        snapshot.get(cardId) ?? NEW_TRIAGE_ENTRY,
        answer,
      );
      update(cardId, entry);
      return operations;
    },
    settle(operation: TriageOperation, error: string | null) {
      const current = snapshot.get(operation.cardId);
      if (current) update(operation.cardId, settleTriage(current, operation, error));
    },
  };
}

export function triageCounts(entries: Iterable<TriageEntry>) {
  const counts = { 1: 0, 2: 0, 4: 0 };
  for (const entry of entries) {
    const answer = visibleRating(entry);
    if (answer) counts[answer.rating]++;
  }
  return counts;
}

export function nextUnrated(
  cards: readonly { id: string }[],
  current: string,
  isRated: (id: string) => boolean,
  wasRated: boolean,
): string | null {
  if (wasRated) return null;
  const index = cards.findIndex(({ id }) => id === current);
  return cards.find(({ id }, i) => i > index && !isRated(id))?.id ?? null;
}
