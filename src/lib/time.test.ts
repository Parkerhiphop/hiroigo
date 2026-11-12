import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

import {
  APP_TIME_ZONE,
  formatAppDate,
  formatAppDateTime,
  studyDayStart,
} from "@/lib/time";

const CROSSING = "2026-11-09T15:30:00.000Z";

describe("app time zone", () => {
  test("uses Asia/Tokyo for clocks and for the daily boundary", () => {
    expect(APP_TIME_ZONE).toBe("Asia/Tokyo");
    expect(studyDayStart(new Date("2026-11-09T14:30:00.000Z"))).toBe(
      "2026-11-08T15:00:00.000Z",
    );
    expect(studyDayStart(new Date("2026-11-09T15:00:00.000Z"))).toBe(
      "2026-11-09T15:00:00.000Z",
    );
  });

  test("shows the Japan calendar day, which is an hour ahead of Taipei", () => {
    const tokyo = formatAppDateTime(CROSSING);
    const taipei = new Intl.DateTimeFormat("zh-Hant", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Taipei",
    }).format(new Date(CROSSING));
    expect(tokyo).not.toBe(taipei);
    expect(tokyo).toMatch(/11月10日/);
    expect(taipei).toMatch(/11月9日/);
    expect(formatAppDate(CROSSING)).toMatch(/11月10日/);
  });

  test("returns an unparseable timestamp unchanged", () => {
    expect(formatAppDateTime("not-a-date")).toBe("not-a-date");
    expect(formatAppDate("not-a-date")).toBe("not-a-date");
  });

  test("names the zone only in the shared constant", () => {
    const hits = sourceFiles(path.join(process.cwd(), "src"))
      .filter((file) => !file.endsWith(".test.ts") && !file.endsWith(".test.tsx"))
      .filter((file) => /Asia\/(?:Tokyo|Taipei)/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(process.cwd(), file));
    expect(hits).toEqual(["src/lib/time.ts"]);
  });
});

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return full.endsWith(".ts") || full.endsWith(".tsx") ? [full] : [];
  });
}
