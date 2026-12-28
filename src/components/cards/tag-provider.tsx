"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { applyCardTags, listTagOptions } from "@/lib/cards/tag-actions";
import { applyTagOverlay, type TagChange, type TagTarget } from "@/lib/cards/tag-bar";

export const TAG_SAVE_ERROR = "標籤沒有存到，請再試一次。";

type ChangeResult =
  { ok: true; change: TagChange; sequence: number } | { ok: false; message: string };

type TagContextValue = {
  options: string[];
  recentLoaded: boolean;
  requestOptions: () => Promise<void>;
  withTags: (card: TagTarget) => TagTarget;
  mutate: (change: TagChange, cards: readonly TagTarget[]) => Promise<ChangeResult>;
  hasPending: boolean;
  markMatchingTagUsed: (tag: string) => void;
};

const TagContext = createContext<TagContextValue | null>(null);

export function useTags() {
  const context = useContext(TagContext);
  if (!context) throw new Error("TagProvider is missing.");
  return context;
}

export function TagProvider({
  options,
  children,
}: {
  options?: string[];
  children: ReactNode;
}) {
  const optionsRequested = useRef(false);
  const [loaded, setLoaded] = useState<string[] | null>(null);
  const [recent, setRecent] = useState(new Map<string, number>());
  const committed = useRef(new Map<string, Map<string, boolean>>());
  const queue = useRef(new Map<string, Promise<ChangeResult>>());
  const sequence = useRef(0);
  const [pending, setPending] = useState<(TagChange & { order: number })[]>([]);

  const requestOptions = useCallback(async () => {
    if (options || optionsRequested.current) return;
    optionsRequested.current = true;
    try {
      const result = await listTagOptions();
      setLoaded(result?.ok ? result.tags.map(({ tag }) => tag) : []);
    } catch {
      setLoaded([]);
    }
  }, [options]);

  function markUsed(tag: string, order: number) {
    setRecent((current) => new Map(current).set(tag, order));
  }

  function markMatchingTagUsed(tag: string) {
    for (const tags of committed.current.values()) tags.delete(tag);
    markUsed(tag, ++sequence.current);
  }

  function mutate(change: TagChange, cards: readonly TagTarget[]) {
    const order = ++sequence.current;
    setPending((current) => [...current, { ...change, order }]);
    const run = async (): Promise<ChangeResult> => {
      // The same tag is serialized across this screen. Recompute its actual
      // changes after earlier requests have committed or rolled back.
      const ids = cards
        .filter((card) => change.ids.includes(card.id))
        .filter(
          (card) =>
            applyTagOverlay(card, committed.current, []).tags.includes(change.tag) !==
            change.add,
        )
        .map(({ id }) => id);
      try {
        if (ids.length) {
          const result = await applyCardTags(
            change.add
              ? { cardIds: ids, add: [change.tag] }
              : { cardIds: ids, remove: [change.tag] },
          );
          if (!result.ok) return result;
          for (const id of ids) {
            const tags = committed.current.get(id) ?? new Map<string, boolean>();
            tags.set(change.tag, change.add);
            committed.current.set(id, tags);
          }
          if (change.add) markUsed(change.tag, order);
        }
        return { ok: true, change: { ...change, ids }, sequence: order };
      } catch {
        return { ok: false, message: TAG_SAVE_ERROR };
      } finally {
        setPending((current) => current.filter((entry) => entry.order !== order));
      }
    };
    const task = (queue.current.get(change.tag) ?? Promise.resolve()).then(run);
    queue.current.set(change.tag, task);
    void task.then(() => {
      if (queue.current.get(change.tag) === task) queue.current.delete(change.tag);
    });
    return task;
  }

  const used = [
    ...recent,
    ...pending.flatMap(({ add, tag, order }) => (add ? [[tag, order] as const] : [])),
  ]
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag);
  const suggestions = [...new Set([...used, ...(options ?? loaded ?? [])])];
  return (
    <TagContext.Provider
      value={{
        options: suggestions,
        recentLoaded: !!options || loaded !== null,
        requestOptions,
        withTags: (card) => applyTagOverlay(card, committed.current, pending),
        mutate,
        hasPending: pending.length > 0,
        markMatchingTagUsed,
      }}
    >
      {children}
    </TagContext.Provider>
  );
}
