import type { Metadata } from "next";

import { ImportPanel } from "@/components/interview/import-panel";

export const metadata: Metadata = { title: "匯入就活題庫" };

export default function ImportInterviewPage() {
  return <ImportPanel />;
}
