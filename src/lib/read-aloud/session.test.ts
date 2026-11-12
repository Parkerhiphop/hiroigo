import { describe, expect, test } from "vitest";

import {
  normalizeReadingText,
  readingCharCount,
  readingLengthGuide,
  readingPreview,
  readingTextConflictMessage,
  readingTextHash,
  readingTitleForPlay,
  readingTitleForSave,
  sortReadingSessions,
} from "@/lib/read-aloud/session";

describe("reading titles", () => {
  test("stores a blank title as 未命名朗讀 and does not copy the first line", () => {
    expect(readingTitleForSave("")).toBe("未命名朗讀");
    expect(readingTitleForSave("   \n  ")).toBe("未命名朗讀");
    expect(readingTitleForSave("  朝の挨拶  ")).toBe("朝の挨拶");
    expect(readingTitleForSave("あ".repeat(80))).toBe("あ".repeat(80));
    expect(readingTitleForSave("あ".repeat(81))).toBeNull();
    expect(readingTitleForPlay("", null)).toBe("未命名朗讀");
  });

  test("keeps a stored title when the player field is empty and replaces it when filled", () => {
    expect(readingTitleForPlay("", "朝の挨拶")).toBe("朝の挨拶");
    expect(readingTitleForPlay("   ", "朝の挨拶")).toBe("朝の挨拶");
    expect(readingTitleForPlay("  夜の挨拶  ", "朝の挨拶")).toBe("夜の挨拶");
    expect(readingTitleForPlay("あ".repeat(81), "朝の挨拶")).toBeNull();
  });
});

describe("reading passage text", () => {
  test("normalizes line endings before hashing and collapses preview whitespace", async () => {
    expect(normalizeReadingText("  おはよう。\r\n今日は。  ")).toBe(
      "おはよう。\n今日は。",
    );
    expect(readingPreview("  おはよう。\n\n今日は   いい天気です。  ")).toBe(
      "おはよう。 今日は いい天気です。",
    );
    expect(readingPreview("短い")).toBe("短い");
    const hashed = await readingTextHash("  おはよう。\r\n今日は。  ");
    expect(hashed).toBe(await readingTextHash("おはよう。\n今日は。"));
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(await readingTextHash("おはようございます。")).toBe(
      "bc4e77e6407e004b7c8b2f83de56da665396ef3fa2d64a5a518fd7a82fdcab61",
    );
  });

  test("counts characters the same way the database char_length does", () => {
    expect(readingCharCount("おはようございます。")).toBe(10);
  });

  test("warns past a minute and a half without changing the text", () => {
    expect(readingLengthGuide(0).text).toBe("0 字 · 一分半約 450 字");
    expect(readingLengthGuide(450).over).toBe(false);
    expect(readingLengthGuide(451)).toEqual({
      over: true,
      warning: "（僅供參考，仍可播放）",
      text: "451 字 · 一分半約 450 字（僅供參考，仍可播放）",
    });
  });

  test("names the other passage when an edit would duplicate it", () => {
    expect(readingTextConflictMessage("朝の挨拶")).toBe(
      "這段文字已在「朝の挨拶」裡。請改到那一筆編輯，或再改一下文字。話稿尚未儲存。",
    );
  });

  test("orders history by the latest play", () => {
    expect(
      sortReadingSessions([
        { id: "old", lastPlayedAt: "2026-11-01T00:00:00.000Z" },
        { id: "new", lastPlayedAt: "2026-11-02T00:00:00.000Z" },
      ]).map((item) => item.id),
    ).toEqual(["new", "old"]);
  });
});
