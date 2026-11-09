import Link from "next/link";

import { cn } from "cn";
import { APP_NAV, isNavItemActive } from "@/lib/navigation";

export function AppNav({
  pathname,
  orientation,
  className,
  id,
}: {
  pathname: string;
  orientation: "horizontal" | "vertical";
  className?: string;
  id?: string;
}) {
  const horizontal = orientation === "horizontal";

  return (
    <nav
      id={id}
      aria-label="主要導覽"
      className={cn(
        horizontal ? "grid grid-flow-col auto-cols-fr" : "flex flex-col gap-1",
        className,
      )}
    >
      {APP_NAV.map((item) => {
        const active = isNavItemActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center text-muted-foreground transition-colors hover:text-foreground",
              horizontal
                ? "min-w-0 flex-col gap-1 px-0.5 py-2 text-[10px] leading-none"
                : "gap-3 rounded-lg px-3 py-2 text-sm",
              active && "text-primary",
              !horizontal && active && "bg-muted font-medium",
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            <span className={horizontal ? "truncate" : undefined}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
