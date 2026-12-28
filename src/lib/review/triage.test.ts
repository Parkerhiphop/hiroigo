import { describe, expect, test } from "vitest";

import { TRIAGE_CHOICES, triageSchedule } from "@/lib/review/triage";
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
