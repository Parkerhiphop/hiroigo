"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  HistorySaveButton,
  HistorySaveDetails,
  isSaved,
  type SaveState,
} from "./history-save-row";
import { batchResultText, runBatchSave } from "@/lib/lookup/batch-save";
import {
  saveHistoryLookup,
  saveHistoryManual,
  type HistorySaveResult,
} from "@/lib/lookup/save-history-actions";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { loadMoreLookupHistory } from "@/lib/lookup/history-actions";
import type { HistoryLookup, HistoryPage } from "@/lib/lookup/history";
import {
  formatHistoryDay,
  formatHistoryTime,
  historyRowHref,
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
  // Preserve the loaded rows while saving, even if a server action refreshes page props.
  const [firstPage] = useState(initial);
  const initialPage = kind === "unsaved" ? firstPage : initial;
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [confirm, setConfirm] = useState(false);
  const [batch, setBatch] = useState<{ completed: number; total: number } | null>(null);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const [additional, setAdditional] = useState<HistoryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const nextCursor = additional ? additional.nextCursor : initialPage.nextCursor;
  const groups = new Map<string, HistoryLookup[]>();
  const today = new Date(now);
  const loadedRows = [...initialPage.rows, ...(additional?.rows ?? [])];
  const unsaved = loadedRows.filter((row) => !isSaved(states[row.id]));
  for (const row of loadedRows) {
    const day = formatHistoryDay(row.lastLookedUpAt, today);
    const group = groups.get(day);
    if (group) group.push(row);
    else groups.set(day, [row]);
  }

  function setRow(id: string, state: SaveState) {
    setStates((previous) => ({ ...previous, [id]: state }));
  }

  async function save(id: string, inBatch = false, entryId?: string) {
    setRow(id, { status: "saving" });
    try {
      const state = await saveHistoryLookup(id, inBatch, entryId);
      setRow(id, state);
      return state.status;
    } catch {
      setRow(id, { status: "error", message: "沒有存成功，再按一次「＋」。" });
      return "error" as const;
    }
  }

  async function saveOne(id: string, entryId?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await save(id, false, entryId);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function manual(
    id: string,
    form: FormData,
    entryId?: string,
  ): Promise<HistorySaveResult> {
    if (lock.current) return { status: "error", message: "沒有存成功，再按一次「＋」。" };
    lock.current = true;
    setBusy(true);
    try {
      const state = await saveHistoryManual(id, form, entryId);
      if (isSaved(state)) setRow(id, state);
      return state;
    } catch {
      return { status: "error", message: "沒有存成功，再按一次「＋」。" };
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function startBatch() {
    if (lock.current) return;
    lock.current = true;
    stop.current = false;
    setConfirm(false);
    setResult("");
    setBatch({ completed: 0, total: unsaved.length });
    try {
      const summary = await runBatchSave(
        unsaved.map((row) => row.id),
        (id) => save(id, true),
        () => stop.current,
        (completed) => setBatch({ completed, total: unsaved.length }),
      );
      setResult(batchResultText(summary));
    } finally {
      lock.current = false;
      setBatch(null);
    }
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
        rows: [
          ...(previous?.rows ?? []),
          ...next.rows.filter((row) => !loadedRows.some((old) => old.id === row.id)),
        ],
        nextCursor: next.nextCursor,
      }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (kind === "unsaved" && loadedRows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed px-4 py-7 text-center text-sm text-muted-foreground">
        <p>查過的單字都收藏了</p>
        <Link
          href="/review?looked=1"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-3")}
        >
          複習查過的卡
        </Link>
      </div>
    );
  }

  return (
    <>
      {kind === "unsaved" && (
        <>
          {result && (
            <p role="status" className="rounded-xl border px-3 py-2 text-sm">
              {result}
            </p>
          )}
          {confirm ? (
            <div
              role="dialog"
              aria-label="全部收藏"
              className="space-y-2 rounded-xl border p-3"
            >
              <p className="font-medium">收藏 {unsaved.length} 個字？</p>
              <p className="text-sm text-muted-foreground">
                每個字會呼叫一次 AI 補中文意思，計入用量。
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setConfirm(false)}>
                  取消
                </Button>
                <Button type="button" onClick={startBatch}>
                  收藏
                </Button>
              </div>
            </div>
          ) : batch ? (
            <div className="flex items-center justify-between gap-2">
              <Button disabled>
                收藏中 {batch.completed} / {batch.total}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  stop.current = true;
                }}
              >
                停止
              </Button>
            </div>
          ) : unsaved.length > 0 ? (
            <div>
              <Button disabled={busy || loading} onClick={() => setConfirm(true)}>
                全部收藏（{unsaved.length}）
              </Button>
            </div>
          ) : null}
        </>
      )}
      {Array.from(groups, ([day, rows]) => (
        <section
          key={day}
          inert={confirm}
          className={cn("flex min-w-0 flex-col gap-1", confirm && "opacity-50")}
        >
          <h2 className="px-0.5 text-xs text-muted-foreground">{day}</h2>
          <ul className="divide-y rounded-xl border">
            {rows.map((row) => {
              const { id, text, label, count, lastLookedUpAt, reading } = row;
              const state = states[id];
              const disabled = busy || !!batch || confirm;
              return (
                <li key={id}>
                  <div className="flex items-center gap-2 px-3 py-2">
                    <Link
                      href={historyRowHref(text, row.cardIds, kind)}
                      prefetch={false}
                      className="min-w-0 flex-1 text-sm hover:underline"
                    >
                      <span className="flex flex-wrap items-baseline gap-x-1.5">
                        <span
                          lang="ja"
                          className="line-clamp-2 min-w-0 max-w-full wrap-anywhere"
                        >
                          {text}
                        </span>
                        {reading && (
                          <span
                            lang="ja"
                            className="min-w-0 text-xs text-muted-foreground wrap-anywhere"
                          >
                            {reading}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={badgeClass}>{label}</span>
                        <span className={badgeClass}>查 {count}</span>
                        {kind !== "unsaved" && row.cardIds.length > 0 && (
                          <span className="text-xs text-muted-foreground">✓ 已收藏</span>
                        )}
                        {kind === "unsaved" && (
                          <time
                            dateTime={lastLookedUpAt}
                            className="text-xs text-muted-foreground tabular-nums"
                          >
                            {formatHistoryTime(lastLookedUpAt)}
                          </time>
                        )}
                      </span>
                    </Link>
                    {kind === "unsaved" ? (
                      <HistorySaveButton
                        row={row}
                        state={state}
                        disabled={disabled}
                        onSave={() => saveOne(id)}
                      />
                    ) : (
                      <time
                        dateTime={lastLookedUpAt}
                        className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
                      >
                        {formatHistoryTime(lastLookedUpAt)}
                      </time>
                    )}
                  </div>
                  {kind === "unsaved" && (
                    <HistorySaveDetails
                      state={state}
                      disabled={disabled}
                      onSave={(entryId) => saveOne(id, entryId)}
                      onManual={(form, entryId) => manual(id, form, entryId)}
                      onCancel={() => setRow(id, { status: "skipped" })}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="py-2 text-center text-sm text-muted-foreground">
        {nextCursor ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || busy || !!batch || confirm}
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
