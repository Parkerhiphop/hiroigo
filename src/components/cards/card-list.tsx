"use client";

import Link from "next/link";
import { useState } from "react";

import { CardTags } from "@/components/cards/card-tags";
import { LevelBadge, TagChips } from "@/components/cards/level-badge";
import { SelectionToolbar } from "@/components/cards/selection-toolbar";
import { TagBar } from "@/components/cards/tag-bar";
import { TagProvider, useTags } from "@/components/cards/tag-provider";
import { Button } from "@/components/ui/button";
import type { LibraryCard } from "@/lib/cards/library";
import { cardSearchHref, type CardSearch } from "@/lib/cards/search";
import { formatAppDateTime } from "@/lib/time";

type ListProps = {
  cards: LibraryCard[];
  count: number;
  search: CardSearch;
  onEnterTriage: () => void;
};

export function CardList({ options, ...props }: ListProps & { options: string[] }) {
  return (
    <TagProvider options={options}>
      <CardRows {...props} />
    </TagProvider>
  );
}

function CardRows({ cards, count, search, onEnterTriage }: ListProps) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Map<string, LibraryCard>>(new Map());
  const [allMatching, setAllMatching] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [reviewUpdates, setReviewUpdates] = useState<
    Record<string, Pick<LibraryCard, "hasReviewState" | "due">>
  >({});
  const rows = cards.map((card) => ({ ...card, ...reviewUpdates[card.id] }));
  const byId = new Map(rows.map((card) => [card.id, card]));
  const selected = [...picked.values()].map(
    (card) => byId.get(card.id) ?? { ...card, ...reviewUpdates[card.id] },
  );

  function stop() {
    setSelecting(false);
    setPicked(new Map());
    setAllMatching(false);
  }

  function toggle(card: LibraryCard) {
    const next = new Map(allMatching ? byId : picked);
    if (next.has(card.id)) next.delete(card.id);
    else next.set(card.id, card);
    setPicked(next);
    setAllMatching(false);
  }

  if (count === 0 && !selecting) return null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            符合 {count.toLocaleString("zh-TW")} 張
          </p>
          {!selecting && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-w-11"
                onClick={onEnterTriage}
              >
                快速分類
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-w-11"
                onClick={() => {
                  setOpen(null);
                  setSelecting(true);
                }}
              >
                選取
              </Button>
            </div>
          )}
        </div>
      )}
      {selecting && count > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Button
            type="button"
            variant="link"
            className="min-h-11 p-0"
            onClick={() => {
              setAllMatching(false);
              setPicked(byId);
            }}
          >
            全選這一頁
          </Button>
          {count > cards.length && (
            <Button
              type="button"
              variant="link"
              className="h-auto min-h-11 max-w-full p-0 whitespace-normal"
              aria-pressed={allMatching}
              onClick={() => setAllMatching(true)}
            >
              選取全部 {count.toLocaleString("zh-TW")} 張符合的卡片
            </Button>
          )}
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((card) => (
          <li key={card.id}>
            <CardRow
              card={card}
              search={search}
              selecting={selecting}
              checked={allMatching || picked.has(card.id)}
              open={open === card.id}
              onOpen={() => setOpen((current) => (current === card.id ? null : card.id))}
              onToggle={() => toggle(card)}
            />
          </li>
        ))}
      </ul>
      {selecting && (
        <SelectionToolbar
          key={allMatching ? "all" : [...picked.keys()].sort().join(",")}
          selected={selected}
          matchingCount={allMatching ? count : null}
          search={search}
          onFinish={stop}
          onEnterTriage={() => {
            stop();
            onEnterTriage();
          }}
          onReview={(updates) =>
            setReviewUpdates((current) => ({ ...current, ...updates }))
          }
        />
      )}
    </div>
  );
}

function CardRow({
  card,
  search,
  selecting,
  checked,
  open,
  onOpen,
  onToggle,
}: {
  card: LibraryCard;
  search: CardSearch;
  selecting: boolean;
  checked: boolean;
  open: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const { withTags } = useTags();
  const tags = withTags(card).tags;
  const libraryHref = cardSearchHref(search);
  const href =
    libraryHref === "/cards"
      ? `/cards/${card.id}`
      : `/cards/${card.id}?${new URLSearchParams({ from: libraryHref })}`;
  const body = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 lang="ja" className="text-lg font-medium wrap-anywhere">
            {card.front}
          </h2>
          {card.reading && (
            <span lang="ja" className="text-sm text-muted-foreground wrap-anywhere">
              {card.reading}
            </span>
          )}
          <LevelBadge level={card.jlptLevel} />
        </div>
        <CardTags type={card.type} lookupCount={card.lookupCount} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground">
        {card.meaningZh && <p className="min-w-0 wrap-anywhere">{card.meaningZh}</p>}
        <p className="min-w-0 text-xs wrap-anywhere">
          {card.sources.map(({ label }) => label).join("、")} ·{" "}
          {card.due ? `下次 ${formatAppDateTime(card.due)}` : "尚未複習"}
        </p>
      </div>
    </>
  );
  if (selecting) {
    return (
      <label
        className={`flex cursor-pointer gap-3 rounded-xl border px-3 py-3 sm:px-4 ${
          checked ? "border-primary bg-primary/5" : "bg-card"
        }`}
      >
        <input
          type="checkbox"
          className="mt-1.5 size-5 shrink-0 accent-primary"
          checked={checked}
          onChange={onToggle}
          aria-label={`選取：${card.front}`}
        />
        <div className="min-w-0 flex-1">
          {body}
          <div className="mt-1">
            <TagChips tags={tags} />
          </div>
        </div>
      </label>
    );
  }
  return (
    <article className="rounded-xl border bg-card">
      <Link
        href={href}
        className="block rounded-t-xl px-3 pt-3 pb-2 hover:bg-muted/50 sm:px-4"
      >
        {body}
      </Link>
      <div className="px-3 pb-2 sm:px-4">
        {open ? (
          <div className="grid min-w-0 gap-1 border-t pt-2">
            <TagBar cards={[card]} />
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-11 w-fit min-w-11"
              onClick={onOpen}
            >
              收合
            </Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            <TagChips tags={tags} max={20} />
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-11 min-w-11"
              aria-label={`加標籤：${card.front}`}
              onClick={onOpen}
            >
              ＋標籤
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
