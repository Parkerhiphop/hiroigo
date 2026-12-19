import { APP_TIME_ZONE } from "@/lib/time";

export const INPUT_KEY = ":input:";
export const SOURCE_KEY = ":input-source:";
export const HISTORY_KINDS = {
  all: "全部",
  input: "解析",
  vocab: "單字",
  grammar: "文法",
  unsaved: "未收藏",
} as const;

export type HistoryKind = keyof typeof HISTORY_KINDS;
export type HistoryCursor = { lastLookedUpAt: string; id: string };

export function parseHistoryKind(value: string | string[] | undefined): HistoryKind {
  const kind = Array.isArray(value) ? value[0] : value;
  return kind === "input" || kind === "vocab" || kind === "grammar" || kind === "unsaved"
    ? kind
    : "all";
}

export function classifyLookup({
  kind,
  reading_key,
}: {
  kind: string;
  reading_key: string;
}) {
  const type =
    reading_key === INPUT_KEY || reading_key === SOURCE_KEY
      ? "input"
      : kind === "grammar"
        ? "grammar"
        : "vocab";
  return HISTORY_KINDS[type];
}

export function buildHistoryCursorCondition({ lastLookedUpAt, id }: HistoryCursor) {
  return `last_looked_up_at.lt.${lastLookedUpAt},and(last_looked_up_at.eq.${lastLookedUpAt},id.gt.${id})`;
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const weekdays = "日一二三四五六";
const dayMs = 86_400_000;

function calendarDay(date: Date) {
  const parts = dayFormat.formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return { year, month, day, utc: Date.UTC(year, month - 1, day) };
}

export function formatHistoryDay(iso: string, now: Date): string {
  const date = calendarDay(new Date(iso));
  const today = calendarDay(now);
  if (date.utc === today.utc) return "今天";
  if (date.utc === today.utc - dayMs) return "昨天";
  const year = date.year === today.year ? "" : `${date.year}/`;
  const weekday = weekdays[new Date(date.utc).getUTCDay()];
  return `${year}${date.month}/${date.day}（${weekday}）`;
}

export function formatHistoryTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

export function historyRowHref(
  text: string,
  cardIds: readonly string[],
  kind: HistoryKind,
) {
  if (cardIds.length === 1) {
    const from = kind === "all" ? "/history" : `/history?kind=${kind}`;
    return `/cards/${cardIds[0]}?${new URLSearchParams({ from })}`;
  }
  if (cardIds.length > 1) {
    return `/cards?${new URLSearchParams({ q: text, type: "vocab" })}`;
  }
  return `/?q=${encodeURIComponent(text)}`;
}
