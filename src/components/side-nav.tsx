"use client";

import { usePathname } from "next/navigation";

import { AppNav } from "@/components/app-nav";

export function SideNav({ className }: { className?: string }) {
  const pathname = usePathname();
  return <AppNav pathname={pathname} orientation="vertical" className={className} />;
}
