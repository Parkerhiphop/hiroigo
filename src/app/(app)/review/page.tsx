import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "複習" };

export default function ReviewPage() {
  return (
    <PlaceholderPage
      kicker="複習"
      title="今天要看的卡片"
      description="每日複習會用 FSRS 排程。離線複習要等 Service Worker 和 IndexedDB 那一刀，現在這個分頁只佔好位置。"
    />
  );
}
