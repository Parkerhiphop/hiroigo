import { describe, expect, test } from "vitest";

import { readingCharCount, readingTitle } from "@/lib/read-aloud/session";

describe("readingTitle", () => {
  test("uses the first non-empty line and truncates it", () => {
    expect(readingTitle("  \nおはようございます。\n次の行")).toBe("おはようございます。");
    expect(readingTitle(`あ${"い".repeat(80)}`)).toBe(`${"あ"}${"い".repeat(38)}…`);
    expect(readingTitle("   \n  ")).toBe("未命名朗讀");
  });

  test("counts characters the same way the database char_length does", () => {
    expect(readingCharCount("おはようございます。")).toBe(10);
  });
});
