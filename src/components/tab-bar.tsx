"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { AppNav } from "@/components/app-nav";

const navClassName = "pb-[max(0.35rem,env(safe-area-inset-bottom))]";

export function TabBar() {
  return (
    <div
      data-app-tab-bar
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur md:hidden"
    >
      <Suspense
        fallback={
          <AppNav pathname="" orientation="horizontal" className={navClassName} />
        }
      >
        <ActiveTabNav />
      </Suspense>
    </div>
  );
}

function ActiveTabNav() {
  const pathname = usePathname();
  return <AppNav pathname={pathname} orientation="horizontal" className={navClassName} />;
}
