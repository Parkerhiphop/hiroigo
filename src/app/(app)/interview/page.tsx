import type { Metadata } from "next";

import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "就活" };

export default function InterviewPage() {
  return (
    <PlaceholderPage
      kicker="就活"
      title="面試之前，先講一遍"
      description="就職面試練習會放在這裡。自我介紹、志望動機、反問，都還沒有開始做。"
    />
  );
}
