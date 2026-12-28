"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { TagBar } from "@/components/cards/tag-bar";
import { TAG_SAVE_ERROR, useTags } from "@/components/cards/tag-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import type { LibraryCard } from "@/lib/cards/library";
import { cardSearchHref, type CardSearch } from "@/lib/cards/search";
import { applyCardTags } from "@/lib/cards/tag-actions";
import type { TagChange } from "@/lib/cards/tag-bar";
import { runTriageChunks } from "@/lib/review/bulk-triage";
import {
  TRIAGE_CHOICES,
  triageFilterParams,
  type TriageRating,
} from "@/lib/review/triage";
import { triageCards, undoTriageCards } from "@/lib/review/triage-actions";

type Notice = {
  text: string;
  undo?: () => Promise<string | null>;
  clearAfterUndo?: boolean;
};
type ReviewUpdates = Record<string, Pick<LibraryCard, "hasReviewState" | "due">>;

export function SelectionToolbar({
  selected,
  matchingCount,
  search,
  onFinish,
  onReview,
}: {
  selected: LibraryCard[];
  matchingCount: number | null;
  search: CardSearch;
  onFinish: () => void;
  onReview: (updates: ReviewUpdates) => void;
}) {
  const router = useRouter();
  const { mutate, markMatchingTagUsed, hasPending } = useTags();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const confirmSent = useRef(false);
  const lastTag = useRef(0);
  const count = matchingCount ?? selected.length;
  const formattedCount = count.toLocaleString("zh-TW");
  const allReviewed = selected.every(({ hasReviewState }) => hasReviewState);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function tagged(change: TagChange, sequence: number) {
    if (sequence < lastTag.current) return;
    lastTag.current = sequence;
    setError(null);
    const { ids, tag, add } = change;
    setNotice({
      text: add
        ? `已為 ${ids.length} 張卡加上「${tag}」`
        : `已從 ${ids.length} 張卡移除「${tag}」`,
      undo: async () => {
        const result = await mutate({ ...change, add: !add }, selected);
        if (!result.ok) return result.message;
        router.refresh();
        return null;
      },
    });
    router.refresh();
  }

  async function confirmTag(tag: string) {
    if (confirmSent.current) return;
    confirmSent.current = true;
    const query = cardSearchHref({ ...search, page: 1 }).split("?")[1] ?? "";
    try {
      const result = await applyCardTags({
        matching: Object.fromEntries(new URLSearchParams(query)),
        add: [tag],
      });
      if (!result.ok) {
        confirmSent.current = false;
        setError(result.message);
        router.refresh();
        return;
      }
      setConfirm(null);
      markMatchingTagUsed(tag);
      setNotice({
        text: `已為 ${result.count.toLocaleString("zh-TW")} 張卡加上「${tag}」`,
      });
      router.refresh();
    } catch {
      confirmSent.current = false;
      setError(TAG_SAVE_ERROR);
    }
  }

  async function rate(rating: TriageRating, label: string) {
    const chunks = await runTriageChunks(
      selected.map(({ id }) => id),
      async (ids) => {
        const result = await triageCards(ids, rating);
        return result.ok ? result.cards : null;
      },
    );
    const results = chunks.flatMap((chunk) => chunk ?? []);
    const applied = results.filter((card) => card.status === "applied");
    const skipped = results.filter((card) => card.status === "skipped");
    const failed = selected.length - applied.length - skipped.length;
    onReview(
      Object.fromEntries(
        applied.map(({ cardId, due }) => [cardId, { hasReviewState: true, due }]),
      ),
    );
    let text = `${applied.length} 張標成「${label}」`;
    if (skipped.length || failed) text += `，${skipped.length} 張複習過，沒有變動`;
    if (failed) text += `，${failed} 張沒有存到`;
    setNotice({
      text,
      clearAfterUndo: true,
      undo: applied.length
        ? async () => {
            const chunks = await runTriageChunks(
              applied.map(({ logId }) => logId),
              async (ids) => {
                const result = await undoTriageCards(ids);
                return result.ok ? result.restored : null;
              },
            );
            const restored = new Set(chunks.flatMap((chunk) => chunk ?? []));
            onReview(
              Object.fromEntries(
                applied
                  .filter(({ logId }) => restored.has(logId))
                  .map(({ cardId }) => [cardId, { hasReviewState: false, due: null }]),
              ),
            );
            router.refresh();
            const failed = applied.length - restored.size;
            return failed ? `${restored.size} 張已復原，${failed} 張不能復原。` : null;
          }
        : undefined,
    });
    router.refresh();
  }

  const triageQuery = new URLSearchParams(
    triageFilterParams({
      tag: search.tag,
      level: search.level,
      type: search.type,
      ids: null,
    }),
  ).toString();

  return (
    <section
      aria-label="選取工具列"
      className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 grid max-h-[55dvh] min-w-0 gap-2 overflow-y-auto rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm md:bottom-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <p className="font-medium">已選 {formattedCount} 張</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-11 min-w-11"
          onClick={onFinish}
        >
          完成
        </Button>
      </div>
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-muted px-2">
          <p role="status" className="py-1">
            {notice.text}
          </p>
          {notice.undo && (
            <Button
              type="button"
              size="sm"
              variant="link"
              className="h-11 min-w-11"
              disabled={busy || hasPending}
              onClick={() =>
                void run(async () => {
                  const problem = await notice.undo?.();
                  if (problem) setError(problem);
                  if (!problem || notice.clearAfterUndo)
                    setNotice((current) => (current === notice ? null : current));
                })
              }
            >
              復原
            </Button>
          )}
        </div>
      )}
      {count === 0 ? (
        <p className="text-muted-foreground">勾選卡片後，在這裡點標籤或難易度。</p>
      ) : (
        <>
          <p className="font-medium">標籤</p>
          <TagBar
            cards={selected}
            limit={3}
            onApplied={tagged}
            onConfirmAdd={
              matchingCount === null
                ? undefined
                : (tag) => {
                    if (!lock.current) {
                      confirmSent.current = false;
                      setError(null);
                      setConfirm(tag);
                    }
                  }
            }
          />
          {confirm && (
            <div
              role="group"
              aria-label="確認加標籤"
              className="flex flex-wrap items-center gap-x-2 rounded-lg border px-2"
            >
              <p className="py-1 wrap-anywhere">
                要為 {formattedCount} 張卡加上「{confirm}」嗎？
              </p>
              <Button
                type="button"
                size="sm"
                className="h-11 min-w-11"
                disabled={busy || hasPending}
                onClick={() => void run(() => confirmTag(confirm))}
              >
                加上
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-11 min-w-11"
                disabled={busy}
                onClick={() => {
                  setConfirm(null);
                  setError(null);
                }}
              >
                取消
              </Button>
            </div>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-t pt-1">
            <p className="font-medium">難易度</p>
            {matchingCount === null ? (
              <>
                {TRIAGE_CHOICES.map(({ rating, label }) => (
                  <Button
                    key={rating}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11 min-w-11"
                    disabled={allReviewed || busy}
                    onClick={() => void run(() => rate(rating, label))}
                  >
                    {label}
                  </Button>
                ))}
                {allReviewed && (
                  <p className="text-muted-foreground">選到的卡都複習過了</p>
                )}
              </>
            ) : (
              <>
                <Link
                  href={`/review/triage${triageQuery ? `?${triageQuery}` : ""}`}
                  className={buttonVariants({
                    variant: "link",
                    size: "sm",
                    className: "h-11 min-w-11",
                  })}
                >
                  逐張分類
                </Link>
                {(search.q || search.source) && (
                  <p className="text-muted-foreground">
                    逐張分類只套用標籤、N 級和種類，不套用搜尋文字或來源。
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
