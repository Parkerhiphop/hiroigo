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
      className={cn(horizontal ? "grid grid-cols-5" : "flex flex-col gap-1", className)}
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
                ? "flex-col gap-1 px-1 py-2 text-[11px] leading-none"
                : "gap-3 rounded-lg px-3 py-2 text-sm",
              active && "text-primary",
              !horizontal && active && "bg-muted font-medium",
            )}
          >
            <Icon aria-hidden="true" className={horizontal ? "size-5" : "size-4"} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
