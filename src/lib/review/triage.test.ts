import { describe, expect, test } from "vitest";

import {
  parseTriageFilter,
  TRIAGE_CHOICES,
  triageFilterParams,
  triageSchedule,
} from "@/lib/review/triage";
import { startOfNextAppDay } from "@/lib/time";

const NOW = new Date("2026-12-14T03:00:00.000Z");

describe("triageSchedule", () => {
  test("maps the three choices to Again, Hard and Easy", () => {
    expect(TRIAGE_CHOICES.map(({ label, rating }) => [label, rating])).toEqual([
      ["不會", 1],
      ["模糊", 2],
      ["會", 4],
    ]);
  });

  test("不會 comes back today; 會 waits until after today", () => {
    const again = triageSchedule(1, NOW);
    expect(Date.parse(again.due)).toBeLessThan(startOfNextAppDay(NOW).getTime());
    expect(again.state).toBe(1);
    const easy = triageSchedule(4, NOW);
    expect(Date.parse(easy.due)).toBeGreaterThanOrEqual(startOfNextAppDay(NOW).getTime());
    expect(easy.reps).toBe(1);
  });
});

describe("parseTriageFilter", () => {
  test("reads tag, level, type and ids, and drops bad values", () => {
    const id = "a0000000-0000-4000-8000-000000000001";
    expect(
      parseTriageFilter({ tag: " 面試 ", level: "1", type: "vocab", ids: `${id},bad` }),
    ).toEqual({ tag: "面試", level: 1, type: "vocab", ids: [id] });
    expect(parseTriageFilter({ level: "7", type: "x", tag: "長".repeat(41) })).toEqual({
      tag: null,
      level: null,
      type: null,
      ids: null,
    });
  });

  test("round-trips through URL params", () => {
    const filter = parseTriageFilter({ tag: "面試", level: "2" });
    expect(parseTriageFilter(triageFilterParams(filter))).toEqual(filter);
  });
});
