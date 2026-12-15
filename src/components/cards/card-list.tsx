"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CardTags } from "@/components/cards/card-tags";
import { LevelBadge, TagChips } from "@/components/cards/level-badge";
import { TagSheet } from "@/components/cards/tag-sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import type { LibraryCard } from "@/lib/cards/library";
import { cardSearchHref, type CardSearch } from "@/lib/cards/search";
import { applyCardTags } from "@/lib/cards/tag-actions";
import { formatAppDateTime } from "@/lib/time";

/** The card list, with a selection mode for tagging many cards at once. */
export function CardList({
  cards,
  count,
  search,
}: {
  cards: LibraryCard[];
  count: number;
  search: CardSearch;
}) {
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selectedCount = allMatching ? count : picked.size;
  // Quick sort takes the selected cards, or the list's tag, level and type filters.
  const triageHref = `/review/triage?${new URLSearchParams(
    allMatching
      ? Object.fromEntries(
          [
            ["tag", search.tag],
            ["level", search.level ? String(search.level) : null],
            ["type", search.type],
          ].filter((entry): entry is [string, string] => !!entry[1]),
        )
      : { ids: [...picked].join(",") },
  )}`;
  const pageIds = cards.map(({ id }) => id);

  function stop() {
    setSelecting(false);
    setPicked(new Set());
    setAllMatching(false);
    setSheet(false);
  }

  function toggle(id: string) {
    setAllMatching(false);
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function apply(change: { add: string[]; remove: string[] }) {
    const query = cardSearchHref({ ...search, page: 1 }).split("?")[1] ?? "";
    const result = await applyCardTags(
      allMatching
        ? { matching: Object.fromEntries(new URLSearchParams(query)), ...change }
        : { cardIds: [...picked], ...change },
    );
    if (result.ok) {
      const tag = change.add[0] ?? change.remove[0];
      setMessage(
        change.add.length
          ? `已為 ${result.count} 張卡加上「${tag}」`
          : `已從 ${result.count} 張卡移除「${tag}」`,
      );
      stop();
      router.refresh();
    }
    return result;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted-foreground">
          符合 {count.toLocaleString("zh-TW")} 張
        </p>
        {count > 0 &&
          (selecting ? (
            <Button type="button" variant="outline" size="sm" onClick={stop}>
              完成
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setMessage(null);
                setSelecting(true);
              }}
            >
              選取
            </Button>
          ))}
      </div>
      {message && (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
          {message}
        </p>
      )}
      {selecting && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Button
            type="button"
            variant="link"
            className="h-auto p-0"
            onClick={() => {
              setAllMatching(false);
              setPicked(new Set(pageIds));
            }}
          >
            全選這一頁
          </Button>
          {count > cards.length && (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              aria-pressed={allMatching}
              onClick={() => setAllMatching(true)}
            >
              選取全部 {count.toLocaleString("zh-TW")} 張符合的卡片
            </Button>
          )}
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {cards.map((card) => (
          <li key={card.id}>
            <CardRow
              card={card}
              search={search}
              selecting={selecting}
              checked={allMatching || picked.has(card.id)}
              onToggle={() => toggle(card.id)}
            />
          </li>
        ))}
      </ul>
      {sheet && selectedCount > 0 && (
        <TagSheet
          title={`加到已選的 ${selectedCount.toLocaleString("zh-TW")} 張卡`}
          onApply={apply}
          onClose={() => setSheet(false)}
        />
      )}
      {selecting && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-foreground px-3 py-2 text-sm text-background md:bottom-4">
          <span className="mr-auto">已選 {selectedCount.toLocaleString("zh-TW")} 張</span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={selectedCount === 0}
            onClick={() => setSheet(true)}
          >
            加標籤
          </Button>
          {selectedCount > 0 ? (
            <Link
              href={triageHref}
              className={buttonVariants({ size: "sm", variant: "secondary" })}
            >
              快速分類
            </Link>
          ) : null}
          <Button type="button" size="sm" variant="secondary" onClick={stop}>
            取消
          </Button>
        </div>
      )}
    </div>
  );
}

function CardRow({
  card,
  search,
  selecting,
  checked,
  onToggle,
}: {
  card: LibraryCard;
  search: CardSearch;
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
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
      <div className="mt-1">
        <TagChips tags={card.tags} />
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
        <div className="min-w-0 flex-1">{body}</div>
      </label>
    );
  }
  return (
    <article>
      <Link
        href={href}
        className="block rounded-xl border bg-card px-3 py-3 hover:bg-muted/50 sm:px-4"
      >
        {body}
      </Link>
    </article>
  );
}
