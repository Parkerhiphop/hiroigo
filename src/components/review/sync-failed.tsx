import { Button } from "@/components/ui/button";

/** W4 and W7: ratings that exhausted their quick retries. The queue keeps retrying. */
export function SyncFailed({
  count,
  onRetry,
  triage = false,
}: {
  count: number;
  onRetry: () => void;
  triage?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2"
    >
      <div>
        <p className="text-sm font-medium">
          {count} 筆{triage ? "分類" : "評分"}沒有送出
        </p>
        <p className="text-xs text-muted-foreground">
          {triage ? "可以繼續分，連上線會自動重送" : "已自動重試 3 次，紀錄還在這台裝置"}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={triage ? "min-h-11 min-w-11" : undefined}
        onClick={onRetry}
      >
        重試
      </Button>
    </div>
  );
}
