"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { TagBar } from "@/components/cards/tag-bar";
import { TagProvider, useTags } from "@/components/cards/tag-provider";
import { TagChips } from "@/components/cards/level-badge";
import { Button } from "@/components/ui/button";
import { readSavedCardTags } from "@/lib/cards/tag-actions";
import { MAX_SAVED_TAG_CARDS } from "@/lib/cards/tags";

type SavedTags = Record<string, string[] | null>;
type InputTagContext = {
  openRow: string | null;
  setOpenRow: (row: string) => void;
  saved: SavedTags;
  onSaved: (
    row: string,
    cardId: string,
    duplicate: boolean,
    tags?: string[] | null,
  ) => void;
};

const InputTags = createContext<InputTagContext | null>(null);

export function InputTagProvider({
  enabled,
  cardIds,
  children,
}: {
  enabled: boolean;
  cardIds: string[];
  children: ReactNode;
}) {
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedTags>({});
  const request = useRef<{ key: string; result: Promise<SavedTags> } | null>(null);
  const idsKey = enabled ? [...new Set(cardIds)].sort().join(",") : "";

  async function read(ids: string[]): Promise<SavedTags> {
    try {
      const result = await readSavedCardTags(ids.slice(0, MAX_SAVED_TAG_CARDS));
      if (result.ok)
        return Object.fromEntries(ids.map((id) => [id, result.tags[id] ?? null]));
    } catch {
      // A saved row remains usable if the tag read fails.
    }
    return Object.fromEntries(ids.map((id) => [id, null]));
  }

  useEffect(() => {
    if (!idsKey) return;
    if (request.current?.key !== idsKey) {
      request.current = { key: idsKey, result: read(idsKey.split(",")) };
    }
    let active = true;
    void request.current.result.then((result) => {
      if (active) setSaved((current) => ({ ...current, ...result }));
    });
    return () => {
      active = false;
    };
  }, [idsKey]);

  function onSaved(
    row: string,
    cardId: string,
    duplicate: boolean,
    tags: string[] | null = [],
  ) {
    setOpenRow(row);
    if (duplicate)
      void read([cardId]).then((result) =>
        setSaved((current) => ({ ...current, ...result })),
      );
    else setSaved((current) => ({ ...current, [cardId]: tags }));
  }

  return (
    <TagProvider>
      <InputTags.Provider
        value={enabled ? { openRow, setOpenRow, saved, onSaved } : null}
      >
        {children}
      </InputTags.Provider>
    </TagProvider>
  );
}

export function useInputTagRow(prefetch = true) {
  const row = useId();
  const context = useContext(InputTags);
  const { requestOptions } = useTags();
  const enabled = context !== null;
  useEffect(() => {
    if (enabled && prefetch) void requestOptions();
  }, [enabled, prefetch, requestOptions]);
  return {
    row,
    requestOptions,
    saved: (id: string, duplicate: boolean, tags?: string[] | null) =>
      context?.onSaved(row, id, duplicate, tags),
  };
}

export function InputCardTags({
  row,
  cardId,
  title,
}: {
  row: string;
  cardId: string;
  title: string;
}) {
  const context = useContext(InputTags);
  const { withTags } = useTags();
  if (!context) return null;
  const tags = context.saved[cardId];
  const card = { id: cardId, tags: tags ?? [] };
  return (
    <div className="mt-2 grid min-w-0 gap-2 border-t pt-2">
      {tags === null && <p className="text-sm text-muted-foreground">標籤沒有載入。</p>}
      {context.openRow === row ? (
        <TagBar cards={[card]} />
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <TagChips tags={withTags(card).tags} max={20} />
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-11 min-w-11"
            aria-label={`加標籤：${title}`}
            onClick={() => context.setOpenRow(row)}
          >
            ＋標籤
          </Button>
        </div>
      )}
    </div>
  );
}
