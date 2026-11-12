import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { InterviewBank } from "@/components/interview/interview-bank";
import { listInterviewQuestions } from "@/lib/interview/queries";

export const metadata: Metadata = { title: "就活" };

export default function ShukatsuPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<ShukatsuFallback />}>
      <ShukatsuContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ShukatsuContent({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const raw = Array.isArray(params.open) ? params.open[0] : params.open;
  const { questions, error } = await listInterviewQuestions();
  return (
    <InterviewBank questions={questions} error={error} initialOpenId={raw ?? null} />
  );
}

function ShukatsuFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">就活</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取題庫…</p>
    </div>
  );
}
