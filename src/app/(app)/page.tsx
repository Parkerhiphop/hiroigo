import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { AnalyzePanel } from "@/components/analyze/analyze-panel";
import { buttonVariants } from "@/components/ui/button";
import { parseInputMode } from "@/lib/analyze/input-mode";
import { readRecentLookups } from "@/lib/lookup/history";
import { loadReviewOverview } from "@/lib/review/queries";
import { getUserId } from "@/lib/supabase/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "輸入" };

type HomeSearchParams = {
  mode?: string | string[];
  q?: string | string[];
  from?: string | string[];
};

export default function InputPage({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <h1 className="mx-auto max-w-xl font-display text-4xl tracking-tight">
          今天想查什麼？
        </h1>
      }
    >
      <InputContent searchParams={searchParams} />
    </Suspense>
  );
}

async function InputContent({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  await connection();
  const { mode, q, from } = await searchParams;
  const initialMode = parseInputMode(mode);
  const initialInput = (Array.isArray(q) ? q[0] : q)?.slice(0, 8000) ?? "";
  const supabase = await createClient();
  const recentLookups = readRecentLookups(supabase);
  const userId = await getUserId(supabase);
  return (
    <AnalyzePanel
      key={JSON.stringify([userId, initialMode, initialInput])}
      userId={userId}
      initialMode={initialMode}
      initialInput={initialInput}
      fromSelection={from === "select"}
      recentLookups={recentLookups}
    >
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">正在讀取今日複習…</p>}
      >
        <TodayReview />
      </Suspense>
    </AnalyzePanel>
  );
}

async function TodayReview() {
  const overview = await loadReviewOverview();
  return (
    <section
      aria-labelledby="today-review"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/50 p-4"
    >
      <div>
        <h2 id="today-review" className="font-medium">
          今日複習
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {overview
            ? overview.dueCount + overview.newCount > 0
              ? `${overview.dueCount} 張到期 · ${overview.newCount} 張新卡`
              : "今天沒有要複習的卡片"
            : "複習沒有載入成功。"}
        </p>
      </div>
      <Link className={buttonVariants({ variant: "outline" })} href="/review">
        開始複習
      </Link>
    </section>
  );
}
