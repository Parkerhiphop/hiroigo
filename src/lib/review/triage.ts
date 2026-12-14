import { scheduleRating, type FsrsSnapshot, type RatingGrade } from "@/lib/fsrs/schedule";

/** The quick sort's three answers and the first FSRS rating each one stands for. */
export const TRIAGE_CHOICES = [
  { label: "不會", rating: 1, key: "1" },
  { label: "模糊", rating: 2, key: "2" },
  { label: "會", rating: 4, key: "3" },
] as const satisfies readonly { label: string; rating: RatingGrade; key: string }[];

export type TriageRating = (typeof TRIAGE_CHOICES)[number]["rating"];

export function isTriageRating(value: unknown): value is TriageRating {
  return TRIAGE_CHOICES.some(({ rating }) => rating === value);
}

/** A new card's state after its first rating. */
export function triageSchedule(rating: TriageRating, now: Date): FsrsSnapshot {
  return scheduleRating(null, now, rating).after;
}

export type TriageFilter = {
  tag: string | null;
  level: number | null;
  type: "vocab" | "grammar" | "sentence" | null;
  ids: string[] | null;
};

export type TriageCard = {
  id: string;
  type: "vocab" | "grammar" | "sentence";
  front: string;
  reading: string | null;
  level: number | null;
  meaning: string | null;
  example: string | null;
};

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/** The quick-sort scope from the URL: ?tag=&level=&type= or ?ids=a,b,c. */
export function parseTriageFilter(params: Params): TriageFilter {
  const tag = first(params.tag)?.normalize("NFKC").trim() ?? "";
  const level = Number(first(params.level));
  const type = first(params.type);
  const ids = (first(params.ids) ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    .slice(0, 1000);
  return {
    tag: tag && [...tag].length <= 40 ? tag : null,
    level: Number.isInteger(level) && level >= 1 && level <= 5 ? level : null,
    type: type === "vocab" || type === "grammar" || type === "sentence" ? type : null,
    ids: ids.length ? ids : null,
  };
}

export function triageFilterParams(filter: TriageFilter): Record<string, string> {
  const params: Record<string, string> = {};
  if (filter.tag) params.tag = filter.tag;
  if (filter.level) params.level = String(filter.level);
  if (filter.type) params.type = filter.type;
  if (filter.ids) params.ids = filter.ids.join(",");
  return params;
}
