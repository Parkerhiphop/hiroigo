import type { Metadata } from "next";

import { ReadAloudPlayer } from "@/components/read-aloud/read-aloud-player";

export const metadata: Metadata = { title: "跟讀" };

export default function ShadowingPage() {
  return <ReadAloudPlayer />;
}
