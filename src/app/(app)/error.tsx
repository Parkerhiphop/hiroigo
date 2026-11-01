"use client";

import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">這個頁面沒有載入成功</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        可以再試一次。如果是剛登入，先確認本機 Supabase 還在跑。
      </p>
      <Button type="button" className="mt-6 h-11" onClick={reset}>
        再試一次
      </Button>
    </div>
  );
}
