import { normalizeTag } from "@/lib/cards/tags";

export type TagTarget = { id: string; tags: readonly string[] };
export type TagChange = { tag: string; add: boolean; ids: string[] };

export function tagChips(
  cards: readonly TagTarget[],
  recent: readonly string[],
  limit?: number,
  stableOrder?: readonly string[],
) {
  const applied = cards.flatMap(({ tags }) => tags);
  const counts = new Map<string, number>();
  for (const tag of applied) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const known = [...new Set([...applied, ...recent])];
  const chips = known.map((tag) => {
    const count = counts.get(tag) ?? 0;
    const pressed =
      count === 0 ? false : count === cards.length ? true : ("mixed" as const);
    return { tag, count, pressed };
  });
  const active = chips.filter(({ pressed }) => pressed !== false);
  const available = chips.filter(({ pressed }) => pressed === false);
  const visible = [
    ...active.filter(({ pressed }) => pressed === true),
    ...active.filter(({ pressed }) => pressed === "mixed"),
    ...available.slice(0, limit === undefined ? 4 : Math.max(0, limit - active.length)),
  ].slice(0, limit ?? Infinity);
  if (!stableOrder) return visible;

  const byTag = new Map(chips.map((chip) => [chip.tag, chip]));
  // Keep existing targets in place while a chip changes appearance. A tag
  // added through the input takes priority over an inactive shortcut.
  const inactiveLimit = limit === undefined ? 4 : Math.max(0, limit - active.length);
  const tags = [...new Set([...stableOrder, ...visible.map(({ tag }) => tag)])];
  let inactive = 0;
  return tags
    .flatMap((tag) => {
      const chip = byTag.get(tag);
      if (!chip || (chip.pressed === false && inactive++ >= inactiveLimit)) return [];
      return [chip];
    })
    .slice(0, limit ?? Infinity);
}

export function tagInputMatches(raw: string, options: readonly string[]) {
  const tag = normalizeTag(raw);
  return {
    tag,
    matches: tag ? options.filter((option) => option.includes(tag)).slice(0, 6) : [],
    canCreate: !!tag && !options.includes(tag),
  };
}

export function tagToggle(
  cards: readonly TagTarget[],
  tag: string,
  addOnly = false,
): TagChange {
  const missing = cards.filter(({ tags }) => !tags.includes(tag));
  const add = addOnly || missing.length > 0;
  return { tag, add, ids: (add ? missing : cards).map(({ id }) => id) };
}

export function applyTagOverlay(
  card: TagTarget,
  committed: ReadonlyMap<string, ReadonlyMap<string, boolean>>,
  pending: readonly TagChange[],
): TagTarget {
  const tags = new Set(card.tags);
  const stored = committed.get(card.id);
  stored?.forEach((add, tag) => (add ? tags.add(tag) : tags.delete(tag)));
  for (const change of pending) {
    if (!change.ids.includes(card.id)) continue;
    if (change.add) tags.add(change.tag);
    else tags.delete(change.tag);
  }
  return { id: card.id, tags: [...tags] };
}
