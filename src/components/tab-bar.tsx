"use client";

import { usePathname } from "next/navigation";

import { AppNav } from "@/components/app-nav";

export function TabBar() {
  const pathname = usePathname();

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur md:hidden">
      <AppNav
        pathname={pathname}
        orientation="horizontal"
        className="pb-[max(0.35rem,env(safe-area-inset-bottom))]"
      />
    </div>
  );
}
