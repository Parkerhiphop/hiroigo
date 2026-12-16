import {
  AudioLines,
  BookOpen,
  Briefcase,
  Library,
  ScanSearch,
  type LucideIcon,
} from "lucide-react";

export type AppNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const APP_NAV: readonly AppNavItem[] = [
  { href: "/", label: "輸入", icon: ScanSearch },
  { href: "/review", label: "複習", icon: BookOpen },
  { href: "/shadowing", label: "跟讀", icon: AudioLines },
  { href: "/cards", label: "卡片", icon: Library },
  { href: "/shukatsu", label: "就活", icon: Briefcase },
];

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname === "/history";
  if (
    href === "/shukatsu" &&
    (pathname === "/interview" || pathname.startsWith("/interview/"))
  )
    return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
