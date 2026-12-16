import { expect, test } from "vitest";

import { looksLikeChinese, parseInputMode } from "@/lib/analyze/input-mode";

test.each([
  [undefined, "analyze"],
  ["unknown", "analyze"],
  ["ja", "ja"],
  ["chat", "chat"],
  [["chat", "ja"], "chat"],
] as const)("parses mode %j as %s", (raw, mode) => {
  expect(parseInputMode(raw)).toBe(mode);
});

test.each(["你今天很累嗎", "這個怎麼說"])("recognizes Chinese: %s", (text) => {
  expect(looksLikeChinese(text)).toBe(true);
});

test.each(["勉強", "確認事項", "具体的", "我慢する", "今日は", "他人", "很かな"])(
  "does not flag Japanese: %s",
  (text) => {
    expect(looksLikeChinese(text)).toBe(false);
  },
);
