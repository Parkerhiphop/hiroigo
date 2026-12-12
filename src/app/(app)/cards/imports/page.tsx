import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ImportProgressRefresh } from "@/components/cards/import-progress-refresh";
import { buttonVariants } from "@/components/ui/button";
import type { Json } from "@/lib/supabase/database.types";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { formatAppDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "匯入紀錄" };

const labels: Record<string, string> = {
  done: "完成",
  running: "匯入中",
  partial: "部分失敗",
  failed: "失敗",
};

const reasons: Record<string, string> = {
  reading_unresolved: "缺少讀音",
  audio_missing: "音檔遺失（卡片已匯入）",
  required: "欄位缺漏或超過長度上限",
};

const numberFormat = new Intl.NumberFormat("zh-Hant");
const statusStyle = "shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium";

function object(value: Json) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function count(value: Json | undefined) {
  return typeof value === "number" ? value : 0;
}

export default function ImportsPage() {
  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5">
      <div>
        <Link
          href="/cards"
          className={buttonVariants({ variant: "outline", className: "h-11" })}
        >
          ← 卡片庫
        </Link>
        <h1 className="mt-4 font-display text-4xl tracking-tight">匯入紀錄</h1>
      </div>
      <section className="space-y-3" aria-labelledby="anki-imports">
        <h2 id="anki-imports" className="text-xl font-medium">
          Anki
        </h2>
        <Suspense fallback={<p role="status">正在載入匯入紀錄…</p>}>
          <ImportBatches />
        </Suspense>
      </section>
      <section className="space-y-3" aria-labelledby="obsidian-imports">
        <h2 id="obsidian-imports" className="text-xl font-medium">
          Obsidian
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3">
          <div>
            <p className="font-medium">Obsidian 日文筆記</p>
            <p className="text-sm text-muted-foreground">切片 R3，先分析筆記格式</p>
          </div>
          <span className={statusStyle}>尚未開始</span>
        </div>
      </section>
      <p className="text-sm text-muted-foreground">
        匯入由本機腳本執行。可用腳本的試跑報告確認欄位對應。
      </p>
    </div>
  );
}

async function ImportBatches() {
  await connection();
  const supabase = await createClient();
  const { data: batches, error } = await selectAll(
    supabase
      .from("import_batch")
      .select("id, filename, status, mapping, counts, finished_at"),
    [{ column: "started_at", ascending: false }, { column: "id" }],
  );
  if (error) return <p role="alert">匯入紀錄沒有載入成功。</p>;
  if (!batches.length)
    return <p className="text-sm text-muted-foreground">尚無 Anki 匯入紀錄。</p>;

  const partialIds = batches
    .filter((batch) => batch.status === "partial")
    .map((batch) => batch.id);
  const errors = partialIds.length
    ? await selectAll(supabase.from("import_error").select("batch_id, reason"), [
        { column: "id" },
      ])
    : { data: [], error: null };
  const grouped = new Map<string, Map<string, number>>();
  for (const entry of errors.data ?? []) {
    const group = grouped.get(entry.batch_id) ?? new Map<string, number>();
    group.set(entry.reason, (group.get(entry.reason) ?? 0) + 1);
    grouped.set(entry.batch_id, group);
  }

  return (
    <>
      {batches.some((batch) => batch.status === "running") && <ImportProgressRefresh />}
      {batches.map((batch) => {
        const counts = object(batch.counts);
        const mapping = object(batch.mapping);
        const decks = Array.isArray(mapping.decks)
          ? mapping.decks.filter((deck) => typeof deck === "string")
          : [];
        const name = decks.length ? decks.join("、") : batch.filename;
        const total = count(counts.total);
        const processed = count(counts.processed);
        const summary = [
          `新增 ${numberFormat.format(count(counts.new))}`,
          `併入 ${numberFormat.format(count(counts.merged))}`,
          `失敗 ${numberFormat.format(count(counts.failed))}`,
          `來源複習紀錄 ${numberFormat.format(count(counts.revlog))} 筆`,
        ];
        for (const [key, label] of [
          ["audioFiles", "音檔"],
          ["suspended", "暫停"],
          ["buried", "埋藏"],
          ["cloze", "Cloze"],
          ["unmapped", "未知類型"],
        ]) {
          const value = count(counts[key]);
          if (value) summary.push(`${label} ${numberFormat.format(value)}`);
        }

        return (
          <article
            key={batch.id}
            className="space-y-3 rounded-xl border bg-card px-4 py-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-medium break-words">{name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {summary.join(" · ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={statusStyle}>{labels[batch.status]}</span>
                {batch.finished_at && (
                  <time
                    dateTime={batch.finished_at}
                    className="text-xs text-muted-foreground"
                  >
                    {formatAppDateTime(batch.finished_at)}
                  </time>
                )}
              </div>
            </div>
            {batch.status === "running" && (
              <div className="space-y-1 text-sm text-muted-foreground">
                <progress
                  aria-label={`${name}匯入進度`}
                  value={total > 0 ? processed : undefined}
                  max={total || 1}
                  className="h-2 w-full accent-primary"
                />
                <p>
                  已處理 {numberFormat.format(processed)} / {numberFormat.format(total)}{" "}
                  筆
                </p>
                <p>關閉網頁不影響匯入。腳本中斷後可重跑接續。</p>
              </div>
            )}
            {batch.status === "partial" && (
              <div className="space-y-2 border-t pt-3 text-sm">
                {errors.error ? (
                  <p role="alert">錯誤明細沒有載入成功。</p>
                ) : (
                  <dl className="space-y-1">
                    {[...(grouped.get(batch.id) ?? [])]
                      .toSorted(([a], [b]) => a.localeCompare(b))
                      .map(([reason, amount]) => (
                        <div className="flex justify-between gap-2" key={reason}>
                          <dt>{reasons[reason] ?? reason}</dt>
                          <dd className="shrink-0 text-muted-foreground">
                            {numberFormat.format(amount)} 筆
                          </dd>
                        </div>
                      ))}
                  </dl>
                )}
                <p className="text-muted-foreground">錯誤清單在腳本輸出的報告檔。</p>
              </div>
            )}
          </article>
        );
      })}
    </>
  );
}
