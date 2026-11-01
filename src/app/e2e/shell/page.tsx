import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { PlaceholderPage } from "@/components/placeholder-page";
import { isE2EShellPreviewEnabled } from "@/lib/auth/paths";

export default function E2EShellPage() {
  if (!isE2EShellPreviewEnabled()) notFound();

  return (
    <AppShell>
      <PlaceholderPage
        kicker="測試"
        title="殼層預覽"
        description="這個頁面只在本機端對端測試時出現，用來確認導覽列，不代表已登入。"
      />
    </AppShell>
  );
}
