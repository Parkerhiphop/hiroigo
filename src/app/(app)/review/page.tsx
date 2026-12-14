import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ReviewScreen, type FocusOptions } from "@/components/review/review-screen";
import { loadLevelSummary, loadTagSummary } from "@/lib/cards/queries";
import { isJlptLevel, normalizeTag, tagError } from "@/lib/cards/tags";
import { loadReview, type ReviewFocus } from "@/lib/review/queries";
import { loadTriageCards } from "@/lib/review/triage-queries";
import { loadAutoplayAudio } from "@/lib/settings/queries";
import { startOfNextAppDay } from "@/lib/time";

export const metadata: Metadata = { title: "複習" };

type SearchParams = Record<string, string | string[] | undefined>;

export default function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ReviewFallback />}>
      <ReviewContent searchParams={searchParams} />
    </Suspense>
  );
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parseFocus(params: SearchParams): ReviewFocus | null {
  const tag = first(params.tag);
  if (tag && !tagError(tag)) return { tag: normalizeTag(tag) };
  const level = Number(first(params.level));
  return isJlptLevel(level) ? { level } : null;
}

async function loadFocusOptions(): Promise<FocusOptions | undefined> {
  try {
    const dueBefore = startOfNextAppDay(new Date());
    const [tags, levels] = await Promise.all([
      loadTagSummary(dueBefore),
      loadLevelSummary(dueBefore),
    ]);
    return { tags, levels };
  } catch {
    return undefined;
  }
}

async function loadTriageCount(): Promise<number> {
  try {
    const all = { tag: null, level: null, type: null, ids: null };
    return (await loadTriageCards(all, 1)).total;
  } catch {
    return 0;
  }
}

async function ReviewContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const params = await searchParams;
  const focus = parseFocus(params);
  const scope = first(params.scope);
  const [payload, autoplayAudio, focusOptions, triageCount] = await Promise.all([
    loadReview(new Date(), focus),
    loadAutoplayAudio(),
    focus ? Promise.resolve(undefined) : loadFocusOptions(),
    focus ? Promise.resolve(0) : loadTriageCount(),
  ]);
  return (
    <ReviewScreen
      payload={payload}
      autoplayAudio={autoplayAudio}
      focusOptions={focusOptions}
      triageCount={triageCount}
      startScope={scope === "all" || scope === "due" ? scope : null}
    />
  );
}

function ReviewFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">今日複習</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取今天的卡片…</p>
    </div>
  );
}
