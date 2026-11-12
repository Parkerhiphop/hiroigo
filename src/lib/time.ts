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
  const parts = zonedParts(now, { year: "numeric", month: "2-digit", day: "2-digit" });
  const utcMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  const start = utcMidnight - zoneOffsetMs(new Date(utcMidnight));
  return new Date(start).toISOString();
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
  const parts = new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: APP_TIME_ZONE,
    hourCycle: "h23",
  }).formatToParts(instant);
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
