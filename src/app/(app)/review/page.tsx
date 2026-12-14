import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ReviewScreen } from "@/components/review/review-screen";
import { loadReview } from "@/lib/review/queries";
import { loadAutoplayAudio } from "@/lib/settings/queries";

export const metadata: Metadata = { title: "複習" };

export default function ReviewPage() {
  return (
    <Suspense fallback={<ReviewFallback />}>
      <ReviewContent />
    </Suspense>
  );
}

async function ReviewContent() {
  await connection();
  const [payload, autoplayAudio] = await Promise.all([loadReview(), loadAutoplayAudio()]);
  return <ReviewScreen payload={payload} autoplayAudio={autoplayAudio} />;
}

function ReviewFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">今日複習</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取今天的卡片…</p>
    </div>
  );
}
