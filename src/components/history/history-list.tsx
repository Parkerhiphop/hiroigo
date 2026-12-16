"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { loadMoreLookupHistory } from "@/lib/lookup/history-actions";
import type { HistoryLookup, HistoryPage } from "@/lib/lookup/history";
import {
  formatHistoryDay,
  formatHistoryTime,
  type HistoryKind,
} from "@/lib/lookup/history-rules";

const badgeClass = "shrink-0 rounded-full border px-2 text-xs text-muted-foreground";

export function RetryHistory() {
  return (
    <Button
      type="button"
      className="mt-3"
      variant="outline"
      size="sm"
      onClick={() => window.location.reload()}
    >
      重新整理
    </Button>
  );
}

export function HistoryList({
  initial,
  kind,
  now,
}: {
  initial: HistoryPage;
  kind: HistoryKind;
  now: string;
}) {
  const [additional, setAdditional] = useState<HistoryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const nextCursor = additional ? additional.nextCursor : initial.nextCursor;
  const groups = new Map<string, HistoryLookup[]>();
  const today = new Date(now);
  for (const row of [...initial.rows, ...(additional?.rows ?? [])]) {
    const day = formatHistoryDay(row.lastLookedUpAt, today);
    const group = groups.get(day);
    if (group) group.push(row);
    else groups.set(day, [row]);
  }

  async function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await loadMoreLookupHistory({ kind, cursor: nextCursor });
      if (!next) {
        setFailed(true);
        return;
      }
      setAdditional((previous) => ({
        rows: [...(previous?.rows ?? []), ...next.rows],
        nextCursor: next.nextCursor,
      }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {Array.from(groups, ([day, rows]) => (
        <section key={day} className="flex min-w-0 flex-col gap-1">
          <h2 className="px-0.5 text-xs text-muted-foreground">{day}</h2>
          <ul className="divide-y rounded-xl border">
            {rows.map(({ id, text, label, count, lastLookedUpAt }) => (
              <li key={id}>
                <Link
                  href={`/?q=${encodeURIComponent(text)}`}
                  prefetch={false}
                  className="flex items-start gap-2 px-3 py-2 text-sm hover:bg-muted"
                >
                  <span lang="ja" className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">
                    {text}
                  </span>
                  <span className={badgeClass}>{label}</span>
                  <span className={badgeClass}>查 {count}</span>
                  <time
                    dateTime={lastLookedUpAt}
                    className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
                  >
                    {formatHistoryTime(lastLookedUpAt)}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="py-2 text-center text-sm text-muted-foreground">
        {nextCursor ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={loadMore}
          >
            {loading ? "載入中…" : "載入更多"}
          </Button>
        ) : (
          <p>沒有更早的紀錄了</p>
        )}
        {failed && (
          <p role="alert" className="mt-1.5 text-destructive">
            載入失敗，再試一次
          </p>
        )}
      </div>
    </>
  );
}
