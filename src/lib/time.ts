/**
 * Every user-facing clock and every calendar-day boundary uses this zone.
 * Asia/Tokyo does not observe daylight saving, so a local midnight is a
 * fixed UTC offset, but the offset is read from this name rather than hardcoded.
 */
export const APP_TIME_ZONE = "Asia/Tokyo";

const dateTimeFormat = new Intl.DateTimeFormat("zh-Hant", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: APP_TIME_ZONE,
});

const dateFormat = new Intl.DateTimeFormat("zh-Hant", {
  dateStyle: "medium",
  timeZone: APP_TIME_ZONE,
});

const weekdayFormat = new Intl.DateTimeFormat("zh-Hant", {
  weekday: "short",
  timeZone: APP_TIME_ZONE,
});

// Creating an Intl.DateTimeFormat is far slower than formatting with one, and
// the review queue reads day boundaries thousands of times per request.
const partsFormats = new Map<string, Intl.DateTimeFormat>();

function partsFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let format = partsFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: APP_TIME_ZONE,
      hourCycle: "h23",
    });
    partsFormats.set(key, format);
  }
  return format;
}

/** Settings "last sign-in": date and time in the app zone. */
export function formatAppDateTime(iso: string): string {
  const date = parseIso(iso);
  if (!date) return iso;
  return dateTimeFormat.format(date);
}

/** Passkey enrollment date in the app zone. */
export function formatAppDate(iso: string): string {
  const date = parseIso(iso);
  if (!date) return iso;
  return dateFormat.format(date);
}

/** Inclusive start of the current app-zone calendar day, as a UTC timestamp. */
export function studyDayStart(now = new Date()): string {
  return startOfAppDay(now).toISOString();
}

/** Inclusive start of the app-zone calendar day that contains `now`. */
export function startOfAppDay(now = new Date()): Date {
  const parts = zonedParts(now, { year: "numeric", month: "2-digit", day: "2-digit" });
  return zonedMidnight(parts.year, parts.month, parts.day);
}

/**
 * Exclusive end of today's app-zone calendar day (tomorrow 00:00).
 * A review card is due today when its due instant is strictly earlier.
 */
export function startOfNextAppDay(now = new Date()): Date {
  const parts = zonedParts(now, { year: "numeric", month: "2-digit", day: "2-digit" });
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return zonedMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** Calendar label in the app zone, with a short weekday and no zone abbreviation. */
export function formatAppDayLabel(now = new Date()): string {
  const parts = zonedParts(now, { year: "numeric", month: "numeric", day: "numeric" });
  const weekday = weekdayFormat.format(now).replace("週", "");
  return `${parts.year}/${parts.month}/${parts.day}（${weekday}）`;
}

function zonedMidnight(year: number, month: number, day: number): Date {
  const utcMidnight = Date.UTC(year, month - 1, day);
  return new Date(utcMidnight - zoneOffsetMs(new Date(utcMidnight)));
}

function parseIso(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function zoneOffsetMs(instant: Date): number {
  const parts = zonedParts(instant, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - instant.getTime();
}

function zonedParts(
  instant: Date,
  options: Intl.DateTimeFormatOptions,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = partsFormat(options).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "NaN");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}
