import Link from "next/link";
import { Settings } from "lucide-react";

export function SettingsLink() {
  return (
    <Link
      href="/settings"
      aria-label="設定"
      className="grid size-10 place-items-center rounded-full text-foreground transition-colors hover:bg-muted"
    >
      <Settings aria-hidden="true" className="size-5" />
    </Link>
  );
}
