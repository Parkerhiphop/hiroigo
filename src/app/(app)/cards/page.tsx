import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CardLibrary } from "@/components/cards/card-library";
import { listCards } from "@/lib/cards/queries";
import { isCardType, type CardType } from "@/lib/cards/types";

export const metadata: Metadata = { title: "卡片" };

export default function CardsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<CardsFallback />}>
      <CardsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CardsContent({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>;
}) {
  // Opt out of prerender before Supabase touches the clock. cookies() alone
  // still left Date.now() inside the client during the static pass.
  await connection();
  const params = await searchParams;
  const raw = Array.isArray(params.type) ? params.type[0] : params.type;
  const activeType: CardType | null = raw && isCardType(raw) ? raw : null;
  const { cards, error } = await listCards(activeType);
  return <CardLibrary cards={cards} activeType={activeType} error={error} />;
}

function CardsFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">卡片</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取卡片…</p>
    </div>
  );
}
