"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { LevelBadge } from "@/components/cards/level-badge";
import { triageEntries, triageSubmitQueue } from "@/components/cards/triage-submit-queue";
import { SyncFailed } from "@/components/review/sync-failed";
import { Button } from "@/components/ui/button";
import { CARD_PAGE_SIZE, cardSearchHref, type CardSearch } from "@/lib/cards/search";
import {
  NEW_TRIAGE_ENTRY,
  nextUnrated,
  triageCounts,
  visibleRating,
  type TriagePage,
} from "@/lib/review/inline-triage";
import { TRIAGE_CHOICES, type TriageRating } from "@/lib/review/triage";
import { cn } from "@/lib/utils";

type Seed = Pick<TriagePage, "cards" | "cursor">;
type PageState = TriagePage & { error: boolean };
type Advance = { from: string; top: number; scrollY: number };

const IDLE = { pending: 0, slow: 0, failed: 0, idle: true };
const PREFETCH_ROWS = 14;

export function InlineTriage({
  search,
  seed,
  onFinish,
}: {
  search: CardSearch;
  seed: Seed | null;
  onFinish: () => void;
}) {
  const [scopes] = useState(() => new Map<string, TriagePage>());
  const scope = cardSearchHref({ ...search, page: 1, mode: null });
  return (
    <TriageScope
      key={scope}
      scope={scope}
      seed={seed}
      scopes={scopes}
      onFinish={onFinish}
    />
  );
}

function TriageScope({
  scope,
  seed,
  scopes,
  onFinish,
}: {
  scope: string;
  seed: Seed | null;
  scopes: Map<string, TriagePage>;
  onFinish: () => void;
}) {
  const [page, setPage] = useState<PageState>(() => ({
    ...(scopes.get(scope) ?? {
      cards: seed?.cards ?? [],
      cursor: seed?.cursor ?? null,
      total: null,
    }),
    error: false,
  }));
  const latestPage = useRef(page);
  const entries = useSyncExternalStore(
    triageEntries.subscribe,
    triageEntries.getSnapshot,
    triageEntries.getServerSnapshot,
  );
  const [current, setCurrent] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  const advance = useRef<Advance | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const queue = triageSubmitQueue();
  const sync = useSyncExternalStore(queue.subscribe, queue.getSnapshot, () => IDLE);
  const cards = page.cards;
  const hasMore = page.total === null || page.cursor !== null;

  const loadMore = useCallback(async () => {
    if (inFlight.current || !hasMore || latestPage.current !== page) return;
    const controller = new AbortController();
    inFlight.current = controller;
    const first = page.total === null;
    const params = new URLSearchParams(scope.split("?")[1]);
    if (first) {
      params.set("first", "1");
      if (page.cards.length > 0 && page.cards.length < CARD_PAGE_SIZE) {
        params.set("limit", String(CARD_PAGE_SIZE - page.cards.length));
      }
    }
    if (page.cursor) {
      params.set("after", page.cursor.createdAt);
      params.set("afterId", page.cursor.id);
    }
    try {
      const response = await fetch(`/api/cards/triage?${params}`, {
        signal: controller.signal,
      });
      if (!response.ok || response.redirected)
        throw new Error("Could not load the next page");
      const result: TriagePage = await response.json();
      if (controller.signal.aborted) return;
      const next = {
        cards: [...page.cards, ...result.cards],
        cursor: result.cursor,
        total: first ? page.cards.length + (result.total ?? 0) : page.total,
        error: false,
      };
      scopes.set(scope, next);
      latestPage.current = next;
      const pending = advance.current;
      if (pending && pending.scrollY === window.scrollY) {
        const id = nextUnrated(next.cards, pending.from, isRated, false);
        if (id) {
          currentRef.current = id;
          setCurrent(id);
        }
      }
      setPage(next);
    } catch {
      if (!controller.signal.aborted) {
        const failed = { ...page, error: true };
        latestPage.current = failed;
        setPage(failed);
      }
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [hasMore, page, scope, scopes]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    return () => {
      root.style.overflowAnchor = previous;
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, []);

  useEffect(() => {
    if (!hasMore || page.error) return;
    function prefetch() {
      const marker = list.current?.children[Math.max(0, cards.length - PREFETCH_ROWS)];
      if (
        page.total === null ||
        (marker && marker.getBoundingClientRect().top < viewportBottom())
      ) {
        void loadMore();
      }
    }
    window.addEventListener("scroll", prefetch, { passive: true });
    window.addEventListener("resize", prefetch);
    prefetch();
    return () => {
      window.removeEventListener("scroll", prefetch);
      window.removeEventListener("resize", prefetch);
    };
  }, [cards.length, hasMore, loadMore, page.error, page.total]);

  function moveTo(id: string) {
    currentRef.current = id;
    setCurrent(id);
  }

  function reveal(id: string) {
    const row = elements.current.get(id);
    if (!row) return;
    const rect = row.getBoundingClientRect();
    const top = (bar.current?.getBoundingClientRect().bottom ?? 0) + 8;
    const bottom = viewportBottom() - 8;
    if (rect.top < top || rect.height > bottom - top) scrollBy(rect.top - top);
    else if (rect.bottom > bottom) scrollBy(rect.bottom - bottom);
  }

  function rate(id: string, rating: TriageRating) {
    const wasRated = isRated(id);
    const top = answerRow(elements.current.get(id))?.getBoundingClientRect().top;
    const operations = triageEntries.rate(id, {
      rating,
      logId: crypto.randomUUID(),
      reviewedAt: new Date().toISOString(),
    });
    advance.current =
      !wasRated && top !== undefined ? { from: id, top, scrollY: window.scrollY } : null;
    // Update the keyboard pointer before React renders again.
    moveTo(nextUnrated(cards, id, isRated, wasRated) ?? id);
    for (const operation of operations) queue.enqueue(operation);
  }

  useLayoutEffect(() => {
    const pending = advance.current;
    if (!pending) return;
    const id = nextUnrated(cards, pending.from, isRated, false);
    if (!id && hasMore && !page.error) {
      void loadMore();
      return;
    }
    advance.current = null;
    if (!id || window.scrollY !== pending.scrollY) return;
    currentRef.current = id;
    const next = answerRow(elements.current.get(id));
    if (!next) return;
    const top = advanceTop(pending.top, bar.current, next);
    scrollBy(next.getBoundingClientRect().top - top);
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            !!event.target.closest("input, textarea, select")))
      )
        return;

      const index = Math.max(
        0,
        cards.findIndex(({ id }) => id === currentRef.current),
      );
      const card = cards[index];
      if (!card) return;
      const choice = TRIAGE_CHOICES.find(({ key }) => key === event.key);
      if (choice) {
        event.preventDefault();
        rate(card.id, choice.rating);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        advance.current = null;
        const target = Math.max(
          0,
          Math.min(index + (event.key === "ArrowDown" ? 1 : -1), cards.length - 1),
        );
        moveTo(cards[target].id);
        reveal(cards[target].id);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const counts = triageCounts(cards.flatMap(({ id }) => entries.get(id) ?? []));
  const rated = counts[1] + counts[2] + counts[4];
  const remaining =
    (hasMore ? Math.max(cards.length, page.total ?? 0) : cards.length) - rated;
  const skipped = cards.length - rated;
  const selected = current ?? cards[0]?.id;

  return (
    <section data-inline-triage className="min-w-0">
      <div
        ref={bar}
        className="sticky top-[65px] z-10 grid gap-2 border-b bg-background py-2"
      >
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            {page.total === null && !cards.length
              ? page.error
                ? ""
                : "正在讀取新卡…"
              : `還有 ${remaining.toLocaleString("zh-TW")} 張 · 不會 ${counts[1]} · 模糊 ${counts[2]} · 會 ${counts[4]}`}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-11 min-w-11"
            onClick={onFinish}
          >
            完成
          </Button>
        </div>
        {sync.failed > 0 ? (
          <SyncFailed triage count={sync.failed} onRetry={() => queue.retry()} />
        ) : (
          sync.slow > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              送出中 {sync.slow}
            </p>
          )
        )}
      </div>

      <ul ref={list} className="mt-2 grid gap-2">
        {cards.map((card) => {
          const { id } = card;
          const entry = entries.get(id) ?? NEW_TRIAGE_ENTRY;
          const picked = visibleRating(entry)?.rating;
          return (
            <li
              key={id}
              ref={(element) => {
                if (element) elements.current.set(id, element);
                else elements.current.delete(id);
              }}
              data-triage-card={id}
              className={cn(
                "grid min-w-0 gap-2 rounded-xl border bg-card px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center",
                selected === id && "border-primary ring-1 ring-primary",
              )}
            >
              <Button
                type="button"
                variant="ghost"
                aria-expanded={expanded === id}
                className={cn(
                  "h-auto min-h-11 w-full min-w-0 justify-start p-0 text-left whitespace-normal hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
                  picked && "text-muted-foreground",
                )}
                onClick={() => {
                  advance.current = null;
                  moveTo(id);
                  setExpanded((value) => (value === id ? null : id));
                }}
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span lang="ja" className="text-lg font-medium wrap-anywhere">
                      {card.front}
                    </span>
                    {card.reading && (
                      <span
                        lang="ja"
                        className="text-sm text-muted-foreground wrap-anywhere"
                      >
                        {card.reading}
                      </span>
                    )}
                    <LevelBadge level={card.level} />
                  </span>
                  {expanded === id && (
                    <span className="mt-1 grid gap-1 text-sm text-muted-foreground wrap-anywhere">
                      {card.meaning && <span>{card.meaning}</span>}
                      {card.example && (
                        <span>
                          例：<span lang="ja">{card.example}</span>
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </Button>
              <div data-triage-answers className="grid grid-cols-3 gap-2 sm:gap-1">
                {TRIAGE_CHOICES.map(({ label, rating }) => (
                  <Button
                    key={rating}
                    type="button"
                    variant={picked === rating ? "default" : "outline"}
                    className="h-11 min-w-11 touch-manipulation sm:px-3"
                    aria-label={`${label}：${card.front}`}
                    aria-pressed={picked === rating}
                    onClick={() => rate(id, rating)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              {entry.error && (
                <p role="alert" className="text-sm text-destructive sm:col-span-2">
                  {entry.error}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {page.error ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 p-3">
          <p role="alert" className="text-sm text-destructive">
            沒有載入成功
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void loadMore()}
          >
            再試一次
          </Button>
        </div>
      ) : (
        !hasMore && (
          <div className="mt-2 grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-5 text-center">
            <p className="font-medium">
              {cards.length ? "這個範圍的新卡都看完了" : "這個範圍沒有新卡"}
            </p>
            {skipped > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">
                  還有 {skipped.toLocaleString("zh-TW")} 張沒分
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => {
                    const first = cards.find(({ id }) => !isRated(id));
                    if (!first) return;
                    moveTo(first.id);
                    reveal(first.id);
                  }}
                >
                  從頭看沒分的
                </Button>
              </>
            ) : (
              cards.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={onFinish}
                >
                  完成
                </Button>
              )
            )}
          </div>
        )
      )}
    </section>
  );
}

function isRated(id: string) {
  const entry = triageEntries.getSnapshot().get(id);
  return !!entry && !!visibleRating(entry);
}

function answerRow(element: HTMLLIElement | undefined) {
  return element?.querySelector("[data-triage-answers]");
}

function viewportBottom() {
  const tabs = document.querySelector("[data-app-tab-bar]")?.getBoundingClientRect();
  return tabs?.height ? tabs.top : window.innerHeight;
}

function advanceTop(preferred: number, bar: HTMLDivElement | null, row: Element) {
  const shell = bar?.closest("main")?.previousElementSibling?.getBoundingClientRect();
  const height = bar?.getBoundingClientRect().height ?? 0;
  const min = (shell?.bottom ?? 0) + height;
  const max = viewportBottom() - row.getBoundingClientRect().height;
  return Math.min(Math.max(min, preferred), max);
}

function scrollBy(top: number) {
  window.scrollBy({ top, behavior: "instant" });
}
