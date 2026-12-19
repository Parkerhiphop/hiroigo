export function cardHrefFromHome(cardId: string): string {
  return `/cards/${cardId}?${new URLSearchParams({ from: "/" })}`;
}

export function getCardBackLink(from?: string | string[]) {
  if (from === "/") return { href: "/", label: "← 首頁" };

  if (typeof from === "string" && from.startsWith("/history")) {
    return { href: from, label: "← 查詢紀錄" };
  }

  const href = typeof from === "string" && from.startsWith("/cards?") ? from : "/cards";
  return { href, label: "← 卡片庫" };
}
