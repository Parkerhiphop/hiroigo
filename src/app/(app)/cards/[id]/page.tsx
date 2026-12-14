import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { CardDetail } from "@/components/cards/card-detail";
import { isCardId } from "@/lib/cards/id";
import { getCardDetail } from "@/lib/cards/queries";

export const metadata: Metadata = { title: "卡片詳情" };

export default async function CardDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  await connection();
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  if (!isCardId(id)) notFound();
  const card = await getCardDetail(id);
  if (!card) notFound();
  const backHref =
    typeof from === "string" && from.startsWith("/cards?") ? from : "/cards";
  return <CardDetail card={card} backHref={backHref} />;
}
