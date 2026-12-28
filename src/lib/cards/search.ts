import { isJlptLevel, normalizeTag, tagError, type JlptLevel } from "@/lib/cards/tags";
import { isCardType, type CardType } from "@/lib/cards/types";

export const CARD_PAGE_SIZE = 30;

export type CardSearchParams = Record<string, string | string[] | undefined>;
export type CardSourceFilter = "manual" | "analysis" | `anki:${string}`;
export type CardSearch = {
  q: string;
  type: CardType | null;
  source: CardSourceFilter | null;
  tag: string | null;
  level: JlptLevel | null;
  page: number;
  mode: "triage" | null;
};

export function normalizeCardSearch(value: string): string {
  return value.normalize("NFKC").toLowerCase().trim();
}

export function quotePostgrestValue(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function cardSearchFilter(query: string): string {
  const raw = query.trim();
  if (!raw) return "";
  const variants = new Set([raw, normalizeCardSearch(raw)]);
  const columns = ["lemma", "pattern", "text", "reading", "meaning_zh"];
  return Array.from(variants, (value) => {
    // PostgREST treats asterisks in LIKE filters as wildcards even when quoted.
    const hasAsterisk = value.includes("*");
    const operator = hasAsterisk ? "imatch" : "ilike";
    const pattern = hasAsterisk
      ? value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      : `%${value.replace(/[\\%_]/g, "\\$&")}%`;
    return columns.map(
      (column) => `${column}.${operator}.${quotePostgrestValue(pattern)}`,
    );
  })
    .flat()
    .join(",");
}

export function parseCardSearch(params: CardSearchParams): CardSearch {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const type = first(params.type);
  const source = first(params.source);
  const rawTag = first(params.tag);
  const level = Number(first(params.level));
  const rawPage = first(params.page) ?? "";
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    q: (first(params.q) ?? "").trim(),
    type: type && isCardType(type) ? type : null,
    source:
      source === "manual" || source === "analysis"
        ? source
        : source?.startsWith("anki:") && source.length > 5
          ? `anki:${source.slice(5)}`
          : null,
    tag: rawTag && !tagError(rawTag) ? normalizeTag(rawTag) : null,
    level: isJlptLevel(level) ? level : null,
    mode: first(params.mode) === "triage" ? "triage" : null,
    page: Number.isSafeInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1,
  };
}

export function cardSearchHref({
  q,
  type,
  source,
  tag,
  level,
  page,
  mode,
}: CardSearch): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (source) params.set("source", source);
  if (tag) params.set("tag", tag);
  if (level) params.set("level", String(level));
  if (page > 1) params.set("page", String(page));
  if (mode) params.set("mode", mode);
  const query = params.toString();
  return query ? `/cards?${query}` : "/cards";
}
