import type { Metadata } from "next";

import { AnalyzePanel } from "@/components/analyze/analyze-panel";

export const metadata: Metadata = { title: "解析" };

export default function AnalyzePage() {
  return <AnalyzePanel />;
}
