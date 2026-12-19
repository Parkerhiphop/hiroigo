"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { AppNav } from "@/components/app-nav";

export function SideNav({ className }: { className?: string }) {
  return (
    <Suspense
      fallback={<AppNav pathname="" orientation="vertical" className={className} />}
    >
      <ActiveSideNav className={className} />
    </Suspense>
  );
}

function ActiveSideNav({ className }: { className?: string }) {
  const pathname = usePathname();
  return <AppNav pathname={pathname} orientation="vertical" className={className} />;
}
