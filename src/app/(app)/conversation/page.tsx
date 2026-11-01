import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "對話" };

export default function ConversationPage() {
  return (
    <PlaceholderPage
      kicker="對話"
      title="同一句話，三種說法"
      description="回覆助手會放在這裡，語體分成タメ口、丁寧語和敬語。現在還沒有接上模型。"
    />
  );
}
