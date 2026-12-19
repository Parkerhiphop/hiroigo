import type { Metadata } from "next";
import Link from "next/link";

import { HistoryList, RetryHistory } from "@/components/history/history-list";
import { buttonVariants } from "@/components/ui/button";
import { readLookupHistory } from "@/lib/lookup/history";
import {
  HISTORY_KINDS,
  parseHistoryKind,
  type HistoryKind,
} from "@/lib/lookup/history-rules";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "查詢紀錄" };

const emptyClass =
  "rounded-xl border border-dashed px-4 py-7 text-center text-sm text-muted-foreground";

export default async function LookupHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const kind = parseHistoryKind((await searchParams).kind);
  const initial = await readLookupHistory(await createClient(), kind);
  const hasRows = initial && (initial.rows.length > 0 || initial.nextCursor);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      <header className="space-y-2">
        <Link href="/" className="text-sm text-muted-foreground hover:underline">
          ← 輸入
        </Link>
        <h1 className="font-display text-3xl tracking-tight">查詢紀錄</h1>
        <Link
          href="/review?looked=1"
          prefetch={false}
          className="inline-block text-sm text-primary hover:underline"
        >
          複習查過的卡 ›
        </Link>
      </header>
      {initial && (
        <nav aria-label="種類篩選" className="flex flex-wrap gap-1.5">
          {(Object.keys(HISTORY_KINDS) as HistoryKind[]).map((option) => (
            <Link
              key={option}
              href={option === "all" ? "/history" : `/history?kind=${option}`}
              aria-current={kind === option ? "page" : undefined}
              className={cn(
                buttonVariants({
                  variant: kind === option ? "default" : "outline",
                  size: "sm",
                }),
                "rounded-full",
              )}
            >
              {HISTORY_KINDS[option]}
            </Link>
          ))}
        </nav>
      )}
      {!initial ? (
        <div className={emptyClass}>
          <p>查詢紀錄沒有載入成功。</p>
          <RetryHistory />
        </div>
      ) : hasRows || kind === "unsaved" ? (
        <HistoryList
          key={kind}
          kind={kind}
          initial={initial}
          now={new Date().toISOString()}
        />
      ) : kind === "all" ? (
        <div className={emptyClass}>
          <p>還沒有查詢紀錄。在輸入頁查一個字，就會出現在這裡。</p>
          <Link href="/" className={cn(buttonVariants({ size: "sm" }), "mt-3")}>
            去查字
          </Link>
        </div>
      ) : (
        <p className={emptyClass}>這個種類還沒有紀錄</p>
      )}
    </div>
  );
}
