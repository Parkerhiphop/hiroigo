"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LevelBadge } from "@/components/cards/level-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { isJlptLevel } from "@/lib/cards/tags";
import { CARD_TYPE_LABEL, CARD_TYPES } from "@/lib/cards/types";
import {
  TRIAGE_CHOICES,
  triageFilterParams,
  type TriageCard,
  type TriageFilter,
  type TriageRating,
} from "@/lib/review/triage";
import { moreTriageCards, triageCard, undoTriage } from "@/lib/review/triage-actions";

type Counts = Record<TriageRating, number>;
type Last = { card: TriageCard; logId: string; rating: TriageRating };

const REFILL_BELOW = 5;

function filterHref(filter: TriageFilter, change: Partial<TriageFilter>) {
  const params = new URLSearchParams(triageFilterParams({ ...filter, ...change }));
  const query = params.toString();
  return query ? `/review/triage?${query}` : "/review/triage";
}

export function TriageScreen({
  filter,
  params,
  initialCards,
  initialTotal,
  error,
}: {
  filter: TriageFilter;
  params: Record<string, string>;
  initialCards: TriageCard[];
  initialTotal: number;
  error: string | null;
}) {
  const [rows, setRows] = useState(initialCards);
  const [total, setTotal] = useState(initialTotal);
  const [counts, setCounts] = useState<Counts>({ 1: 0, 2: 0, 4: 0 });
  const [focus, setFocus] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rowsRef = useRef(rows);
  const focusRef = useRef(focus);
  const pendingRef = useRef(pending);
  const refilling = useRef(false);
  useEffect(() => {
    rowsRef.current = rows;
    focusRef.current = focus;
    pendingRef.current = pending;
  });

  async function refill() {
    if (refilling.current) return;
    refilling.current = true;
    try {
      const more = await moreTriageCards(params);
      if (!more.ok) return;
      setTotal(more.total);
      setRows((now) => {
        const seen = new Set(now.map(({ id }) => id));
        return [...now, ...more.cards.filter(({ id }) => !seen.has(id))];
      });
    } finally {
      refilling.current = false;
    }
  }

  async function rate(card: TriageCard, rating: TriageRating) {
    if (pendingRef.current) return;
    setPending(card.id);
    setRowError(null);
    setNotice(null);
    let result: Awaited<ReturnType<typeof triageCard>>;
    try {
      result = await triageCard(card.id, rating);
    } catch {
      result = { ok: false, message: "沒有送出，請再按一次" };
    }
    setPending(null);
    if (!result.ok) {
      setRowError({ id: card.id, message: result.message });
      return;
    }
    const rest = rowsRef.current.filter(({ id }) => id !== card.id);
    setRows(rest);
    setTotal((value) => Math.max(0, value - 1));
    setCounts((value) => ({ ...value, [rating]: value[rating] + 1 }));
    setLast({ card, logId: result.logId, rating });
    setFocus((value) => Math.min(value, Math.max(0, rest.length - 1)));
    if (rest.length < REFILL_BELOW && total - 1 > rest.length) void refill();
  }

  async function undo() {
    if (!last) return;
    const { card, logId, rating } = last;
    setLast(null);
    const result = await undoTriage(logId);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setRows((value) => [card, ...value.filter(({ id }) => id !== card.id)]);
    setTotal((value) => value + 1);
    setCounts((value) => ({ ...value, [rating]: Math.max(0, value[rating] - 1) }));
    setFocus(0);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select"))
        return;
      const list = rowsRef.current;
      if (list.length === 0) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setFocus((value) => Math.min(list.length - 1, Math.max(0, value + step)));
        return;
      }
      const choice = TRIAGE_CHOICES.find(({ key }) => key === event.key);
      const card = list[Math.min(focusRef.current, list.length - 1)];
      if (!choice || !card) return;
      event.preventDefault();
      void rate(card, choice.rating);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // rate reads refs, so the listener does not need to be replaced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scopeLabel = filter.ids
    ? `已選的 ${filter.ids.length} 張卡`
    : [
        filter.level ? `N${filter.level}` : null,
        filter.type ? CARD_TYPE_LABEL[filter.type] : null,
        filter.tag ? `標籤「${filter.tag}」` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "全部新卡";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <header>
        <Link href="/review" className="text-sm text-muted-foreground underline">
          ← 今日複習
        </Link>
        <h1 className="mt-2 font-display text-4xl tracking-tight">快速分類新卡</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {scopeLabel} · 還有 {total.toLocaleString("zh-TW")} 張
        </p>
      </header>

      {!filter.ids && (
        <nav aria-label="分類範圍" className="flex flex-wrap gap-2">
          {[null, 1, 2, 3, 4, 5].map((level) => (
            <Link
              key={level ?? "all"}
              href={filterHref(filter, { level })}
              aria-current={filter.level === level ? "page" : undefined}
              className={buttonVariants({
                size: "sm",
                variant: filter.level === level ? "default" : "outline",
                className: "min-h-9 rounded-full",
              })}
            >
              {level ? `N${level}` : "全部等級"}
            </Link>
          ))}
          {[null, ...CARD_TYPES].map((type) => (
            <Link
              key={type ?? "all-types"}
              href={filterHref(filter, { type })}
              aria-current={filter.type === type ? "page" : undefined}
              className={buttonVariants({
                size: "sm",
                variant: filter.type === type ? "default" : "outline",
                className: "min-h-9 rounded-full",
              })}
            >
              {type ? CARD_TYPE_LABEL[type] : "全部種類"}
            </Link>
          ))}
          {filter.tag && (
            <Link
              href={filterHref(filter, { tag: null })}
              className={buttonVariants({
                size: "sm",
                variant: "default",
                className: "min-h-9 rounded-full",
              })}
              aria-label={`移除標籤篩選：${filter.tag}`}
            >
              {filter.tag} ×
            </Link>
          )}
        </nav>
      )}

      <p className="text-sm text-muted-foreground">
        不會 → 今天複習 · 模糊 → 很快再看 · 會 → 幾天後才出現。鍵盤 1／2／3
        分類，上下鍵移動。點一列可以看意思。
      </p>

      <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
        這一輪：不會 {counts[1]} · 模糊 {counts[2]} · 會 {counts[4]} · 今天會多{" "}
        {counts[1]} 張要複習
      </p>

      {last && (
        <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
          <span>
            「{last.card.front}」標成
            {TRIAGE_CHOICES.find(({ rating }) => rating === last.rating)?.label}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => void undo()}>
            復原
          </Button>
        </div>
      )}
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-10 text-center">
          <p className="text-lg font-medium">這個範圍的新卡都分完了</p>
          <p className="text-sm text-muted-foreground">
            不會 {counts[1]} · 模糊 {counts[2]} · 會 {counts[4]}
          </p>
          <Link href="/review" className={buttonVariants({ variant: "default" })}>
            回到複習
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-xl border">
          {rows.map((card, index) => (
            <li
              key={card.id}
              aria-current={index === focus ? "true" : undefined}
              className={`border-b last:border-b-0 ${index === focus ? "bg-muted/60" : ""}`}
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={open === card.id}
                  onClick={() => {
                    setFocus(index);
                    setOpen((value) => (value === card.id ? null : card.id));
                  }}
                >
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span lang="ja" className="font-medium wrap-anywhere">
                      {card.front}
                    </span>
                    {card.reading && (
                      <span lang="ja" className="text-sm text-muted-foreground">
                        {card.reading}
                      </span>
                    )}
                    <LevelBadge level={isJlptLevel(card.level) ? card.level : null} />
                  </span>
                  {open === card.id && (
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {card.meaning ?? "（沒有意思）"}
                      {card.example && (
                        <span className="block">
                          例：<span lang="ja">{card.example}</span>
                        </span>
                      )}
                    </span>
                  )}
                  {rowError?.id === card.id && (
                    <span role="alert" className="mt-1 block text-sm text-destructive">
                      {rowError.message}
                    </span>
                  )}
                </button>
                <div className="flex shrink-0 gap-1">
                  {TRIAGE_CHOICES.map(({ label, rating }) => (
                    <Button
                      key={rating}
                      type="button"
                      variant="outline"
                      className="h-11 px-2.5"
                      disabled={pending !== null}
                      aria-label={`${label}：${card.front}`}
                      onClick={() => void rate(card, rating)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
