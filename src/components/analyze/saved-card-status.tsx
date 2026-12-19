import Link from "next/link";
import type { ReactNode } from "react";

import { cardHrefFromHome } from "@/lib/cards/back-link";

export function SavedCardStatus({
  state,
  cardId,
  children,
}: {
  state: "added" | "existing";
  cardId: string;
  children?: ReactNode;
}) {
  return (
    <div role="status" className="flex shrink-0 flex-wrap gap-x-1.5 text-sm text-primary">
      <span>{state === "added" ? "✓ 已加入" : "已經有這張卡"}</span>
      <Link className="underline underline-offset-4" href={cardHrefFromHome(cardId)}>
        {state === "added" ? "查看卡片" : "查看"}
      </Link>
      {children}
    </div>
  );
}
