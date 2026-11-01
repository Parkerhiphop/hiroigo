import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "助手" };

export default function AssistantPage() {
  return (
    <PlaceholderPage
      kicker="助手"
      title="查一句，再決定要不要留下"
      description="查單字、翻譯、請 AI 確認用法。查到的結果會先變成建議卡片，由你手動儲存，並記下是在哪裡遇到的。"
    />
  );
}
