import { startOfAppDay, startOfNextAppDay } from "@/lib/time";

export type DueCard = {
  state: number;
  due: string;
};

export type QueueItem = {
  id: string;
  due: string | null;
  state: number | null;
  lookupCount: number;
  lastLookedUpAt: string | null;
  createdAt: string;
};

/** A null session due means the card can be shown immediately. */
export function nextReadyCard<T extends { due: string | null }>(
  queue: readonly T[],
  now: Date,
): { item: T; index: number } | { waitMs: number } | null {
  let earliest = Infinity;
  const nowMs = now.getTime();
  for (const [index, item] of queue.entries()) {
    if (item.due === null) return { item, index };
    const due = Date.parse(item.due);
    if (due <= nowMs) return { item, index };
    if (due < earliest) earliest = due;
  }
  return Number.isFinite(earliest) ? { waitMs: earliest - nowMs } : null;
}

/**
 * Review cards are due for the whole Tokyo day. Learning and relearning
 * cards are due only once their step time has arrived.
 */
export function isDueToday(card: DueCard, now: Date): boolean {
  return isDueBefore(card, now, startOfNextAppDay(now).getTime());
}

function isDueBefore(card: DueCard, now: Date, nextDayStart: number): boolean {
  const due = Date.parse(card.due);
  if (Number.isNaN(due)) return false;
  if (card.state === 2) return due < nextDayStart;
  if (card.state === 1 || card.state === 3) return due <= now.getTime();
  return false;
}

/** Rows in today's review_log whose rating started a new card. */
export function introducedNewCards(
  logs: readonly { stateBefore: number; reviewedAt: string }[],
  now: Date,
): number {
  const start = startOfAppDay(now).getTime();
  const end = startOfNextAppDay(now).getTime();
  return logs.filter((log) => {
    if (log.stateBefore !== 0) return false;
    const at = Date.parse(log.reviewedAt);
    return at >= start && at < end;
  }).length;
}

export function remainingNewCards(
  available: number,
  newPerDay: number,
  introduced: number,
) {
  return Math.min(available, Math.max(0, newPerDay - introduced));
}

/**
 * Due cards first. Inside one Tokyo day, a higher lookup count wins, then
 * a more recent lookup. Across days, the earlier due day stays first.
 * New cards fill the remaining daily quota. `extraNew` is only for an
 * explicit "study more" request and is not part of the automatic queue.
 */
export function buildStudyQueue<T extends QueueItem>(input: {
  items: readonly T[];
  now: Date;
  newPerDay: number;
  introducedToday: number;
  extraNew?: number;
}): T[] {
  const nextDayStart = startOfNextAppDay(input.now).getTime();
  const due = input.items.filter(
    (item): item is T & { due: string; state: number } =>
      item.state != null &&
      item.due != null &&
      isDueBefore({ state: item.state, due: item.due }, input.now, nextDayStart),
  );
  due.sort(compareDue);

  const fresh = input.items
    .filter((item) => item.state == null)
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const slots =
    remainingNewCards(fresh.length, input.newPerDay, input.introducedToday) +
    Math.max(0, input.extraNew ?? 0);
  return [...due, ...fresh.slice(0, slots)];
}

export function heldNewCards<T extends QueueItem>(
  items: readonly T[],
  queued: readonly T[],
): T[] {
  const queuedIds = new Set(queued.map((item) => item.id));
  return items
    .filter((item) => item.state == null && !queuedIds.has(item.id))
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

function compareDue(
  a: QueueItem & { due: string },
  b: QueueItem & { due: string },
): number {
  const dayA = startOfAppDay(new Date(a.due)).getTime();
  const dayB = startOfAppDay(new Date(b.due)).getTime();
  if (dayA !== dayB) return dayA - dayB;
  if (a.lookupCount !== b.lookupCount) return b.lookupCount - a.lookupCount;
  const lookedA = a.lastLookedUpAt ?? "";
  const lookedB = b.lastLookedUpAt ?? "";
  if (lookedA !== lookedB) return lookedB.localeCompare(lookedA);
  return Date.parse(a.due) - Date.parse(b.due) || a.id.localeCompare(b.id);
}

export type FocusScope = "due" | "all";

/**
 * Focused review on a tag or JLPT level. "due" is today's due cards plus
 * every new card in the focus, with no daily new-card limit. "all" shows
 * every card once: earliest due first, then new cards in the order saved.
 */
export function buildFocusQueue<T extends QueueItem>(input: {
  items: readonly T[];
  now: Date;
  scope: FocusScope;
}): T[] {
  if (input.scope === "due") {
    return buildStudyQueue({
      items: input.items,
      now: input.now,
      newPerDay: input.items.length,
      introducedToday: 0,
    });
  }
  const seen = input.items
    .filter((item): item is T & { due: string } => item.state != null && item.due != null)
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || a.id.localeCompare(b.id));
  const fresh = input.items
    .filter((item) => item.state == null || item.due == null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return [...seen, ...fresh];
}
