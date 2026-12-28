"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, type FormEvent } from "react";

import { CardFilterSelect } from "@/components/cards/card-filter-select";
import { CardList } from "@/components/cards/card-list";
import { CardSourceSelect } from "@/components/cards/card-source-select";
import { InlineTriage } from "@/components/cards/inline-triage";
import { triageSubmitQueue } from "@/components/cards/triage-submit-queue";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CardSource, LibraryCard } from "@/lib/cards/library";
import type { TagSummary } from "@/lib/cards/queries";
import { JLPT_LEVELS } from "@/lib/cards/tags";
import {
  CARD_PAGE_SIZE,
  cardSearchHref,
  parseCardSearch,
  type CardSearch,
} from "@/lib/cards/search";
import type { TriagePage } from "@/lib/review/inline-triage";
import { CARD_TYPES, CARD_TYPE_LABEL } from "@/lib/cards/types";

export function CardLibrary({
  cards,
  count,
  search: serverSearch,
  triageSeed,
  sources,
  tags,
  error,
}: {
  cards: LibraryCard[];
  count: number;
  search: CardSearch;
  triageSeed: Pick<TriagePage, "cards" | "cursor"> | null;
  sources: CardSource[];
  tags: TagSummary[];
  error: string | null;
}) {
  const router = useRouter();
  const urlParams = useSearchParams();
  const mode = urlParams.get("mode") === "triage" ? "triage" : null;
  const search: CardSearch = { ...serverSearch, mode };
  const maxPage = Math.ceil(count / CARD_PAGE_SIZE);
  const finishedTriage = useRef(false);

  useEffect(() => {
    if (mode || !finishedTriage.current) return;
    const queue = triageSubmitQueue();
    const unsubscribe = queue.subscribe(refreshWhenIdle);
    refreshWhenIdle();
    return unsubscribe;

    function refreshWhenIdle() {
      if (!queue.getSnapshot().idle) return;
      unsubscribe();
      if (
        window.location.pathname === "/cards" &&
        !new URLSearchParams(window.location.search).has("mode")
      ) {
        finishedTriage.current = false;
        router.refresh();
      }
    }
  }, [mode, router]);

  function enterTriage() {
    window.history.pushState(null, "", cardSearchHref({ ...search, mode: "triage" }));
  }

  function finishTriage() {
    finishedTriage.current = true;
    window.history.pushState(null, "", cardSearchHref({ ...search, mode: null }));
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    if (!mode && triageSubmitQueue().getSnapshot().idle) return;
    event.preventDefault();
    const params = Object.fromEntries(new FormData(event.currentTarget)) as Record<
      string,
      string
    >;
    router.push(cardSearchHref(parseCardSearch({ ...params, mode: mode ?? undefined })));
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl tracking-tight">卡片</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/cards/new" className={buttonVariants({ variant: "ghost" })}>
            新增卡片
          </Link>
          <Link href="/cards/imports" className={buttonVariants({ variant: "outline" })}>
            匯入紀錄
          </Link>
        </div>
      </header>

      <form
        action="/cards"
        onSubmit={submitFilters}
        className="flex flex-col gap-3"
        key={cardSearchHref({ ...search, mode: null })}
      >
        {mode && <input type="hidden" name="mode" value={mode} />}
        {search.type && <input type="hidden" name="type" value={search.type} />}
        <div className="flex gap-2">
          <Input
            name="q"
            type="search"
            defaultValue={search.q}
            aria-label="搜尋卡片"
            placeholder="搜尋日文、讀音、中文…"
            className="h-11"
          />
          <Button type="submit" variant="outline" className="h-11">
            搜尋
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="卡片種類" className="flex flex-wrap gap-2">
            {[null, ...CARD_TYPES].map((type) => (
              <Link
                key={type ?? "all"}
                href={cardSearchHref({ ...search, type, page: 1 })}
                scroll={false}
                aria-current={type === search.type ? "page" : undefined}
                className={buttonVariants({
                  variant: type === search.type ? "default" : "outline",
                  size: "sm",
                  className: "min-h-9 rounded-full",
                })}
              >
                {type ? CARD_TYPE_LABEL[type] : "全部"}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap gap-3">
            <CardSourceSelect sources={sources} value={search.source ?? ""} />
            <CardFilterSelect
              label="標籤"
              name="tag"
              value={search.tag ?? ""}
              options={[
                ...(search.tag && !tags.some(({ tag }) => tag === search.tag)
                  ? [{ value: search.tag, label: search.tag }]
                  : []),
                ...tags.map(({ tag, cardCount }) => ({
                  value: tag,
                  label: `${tag} (${cardCount})`,
                })),
              ]}
            />
            <CardFilterSelect
              label="N 級"
              name="level"
              value={search.level ? String(search.level) : ""}
              options={JLPT_LEVELS.map((level) => ({
                value: String(level),
                label: `N${level}`,
              }))}
            />
          </div>
        </div>
      </form>

      {mode === "triage" ? (
        <InlineTriage search={search} seed={triageSeed} onFinish={finishTriage} />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <>
          {count === 0 ? (
            <>
              <p role="status" className="text-sm text-muted-foreground">
                符合 0 張
              </p>
              <div className="rounded-2xl border bg-muted/50 px-4 py-6 text-center">
                <p className="font-medium wrap-anywhere">
                  {search.q ? `沒有符合「${search.q}」的卡片` : "沒有符合的卡片"}
                </p>
                {search.q && (
                  <Link
                    className={buttonVariants({ variant: "outline", className: "mt-3" })}
                    href={`/?${new URLSearchParams({ q: search.q })}`}
                  >
                    在輸入分頁查
                  </Link>
                )}
              </div>
            </>
          ) : null}
          <CardList
            key={cardSearchHref(search)}
            cards={cards}
            count={count}
            search={search}
            options={tags.map(({ tag }) => tag)}
            onEnterTriage={enterTriage}
          />
          {maxPage > 1 || search.page > 1 ? (
            <nav
              aria-label="卡片分頁"
              className="flex flex-wrap items-center gap-3 text-sm"
            >
              {search.page > 1 && (
                <Link
                  href={cardSearchHref({
                    ...search,
                    page: Math.max(1, Math.min(maxPage, search.page - 1)),
                  })}
                  className={buttonVariants({ variant: "outline" })}
                >
                  上一頁
                </Link>
              )}
              {search.page <= maxPage && (
                <span>
                  第 {search.page} / {maxPage} 頁
                </span>
              )}
              {search.page < maxPage && (
                <Link
                  href={cardSearchHref({ ...search, page: search.page + 1 })}
                  className={buttonVariants({ variant: "outline" })}
                >
                  下一頁
                </Link>
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
