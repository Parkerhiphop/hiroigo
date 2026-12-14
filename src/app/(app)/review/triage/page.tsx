import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { TriageScreen } from "@/components/review/triage-screen";
import { parseTriageFilter, triageFilterParams } from "@/lib/review/triage";
import { loadTriageCards } from "@/lib/review/triage-queries";

export const metadata: Metadata = { title: "快速分類新卡" };

type SearchParams = Record<string, string | string[] | undefined>;

export default function TriagePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<TriageFallback />}>
      <TriageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TriageContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const filter = parseTriageFilter(await searchParams);
  let loaded: Awaited<ReturnType<typeof loadTriageCards>> | null = null;
  try {
    loaded = await loadTriageCards(filter);
  } catch {
    loaded = null;
  }
  const params = triageFilterParams(filter);
  return (
    <TriageScreen
      // A new filter starts a new round.
      key={new URLSearchParams(params).toString()}
      filter={filter}
      params={params}
      initialCards={loaded?.cards ?? []}
      initialTotal={loaded?.total ?? 0}
      error={loaded ? null : "卡片沒有載入成功。"}
    />
  );
}

function TriageFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">快速分類新卡</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取新卡…</p>
    </div>
  );
}
