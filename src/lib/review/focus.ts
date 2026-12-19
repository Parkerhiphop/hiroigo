import { isJlptLevel, normalizeTag, tagError, type JlptLevel } from "@/lib/cards/tags";

export type ReviewFocus = { tag: string } | { level: JlptLevel } | { looked: true };
export const LOOKED_LABEL = "查過的卡";
export type SearchParams = Record<string, string | string[] | undefined>;

export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseFocus(params: SearchParams): ReviewFocus | null {
  if (first(params.looked) === "1") return { looked: true };
  const tag = first(params.tag);
  if (tag && !tagError(tag)) return { tag: normalizeTag(tag) };
  const level = Number(first(params.level));
  return isJlptLevel(level) ? { level } : null;
}
