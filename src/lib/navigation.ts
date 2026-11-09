import {
  AudioLines,
  BookOpen,
  Briefcase,
  House,
  Library,
  MessagesSquare,
  ScanSearch,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export type AppNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const APP_NAV: readonly AppNavItem[] = [
  { href: "/", label: "首頁", icon: House },
  { href: "/analyze", label: "解析", icon: ScanSearch },
  { href: "/cards", label: "卡片", icon: Library },
  { href: "/read", label: "朗讀", icon: AudioLines },
  { href: "/assistant", label: "助手", icon: Sparkles },
  { href: "/conversation", label: "對話", icon: MessagesSquare },
  { href: "/review", label: "複習", icon: BookOpen },
  { href: "/interview", label: "就活", icon: Briefcase },
];

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
