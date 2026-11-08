import type { Metadata } from "next";

import { ReadAloudPlayer } from "@/components/read-aloud/read-aloud-player";

export const metadata: Metadata = { title: "朗讀" };

export default function ReadPage() {
  return <ReadAloudPlayer />;
}
