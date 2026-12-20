import Link from "next/link";
import type { ReactNode } from "react";

import { cardHrefFromHome } from "@/lib/cards/back-link";

export function SavedCardStatus({
  state,
  cardId,
  children,
  collected = false,
}: {
  state: "added" | "existing";
  cardId: string;
  children?: ReactNode;
  collected?: boolean;
}) {
  return (
    <div
      role="status"
      className={`flex shrink-0 flex-wrap gap-x-1.5 text-sm text-primary ${collected ? "max-w-24 flex-col" : ""}`}
    >
      <span>
        {collected ? "✓ 已收藏" : state === "added" ? "✓ 已加入" : "已經有這張卡"}
      </span>
      <Link className="underline underline-offset-4" href={cardHrefFromHome(cardId)}>
        {state === "added" ? "查看卡片" : "查看"}
      </Link>
      {children}
    </div>
  );
}
