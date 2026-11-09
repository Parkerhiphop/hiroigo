import Link from "next/link";

import { cn } from "cn";

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex items-center gap-2 text-foreground", className)}
    >
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center rounded-full bg-primary font-sans text-[11px] font-medium text-primary-foreground"
      >
        日
      </span>
      <span className="font-sans text-xl leading-none font-medium tracking-tight">
        拾い語
      </span>
    </Link>
  );
}
