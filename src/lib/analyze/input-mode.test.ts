import { expect, test } from "vitest";

import { parseInputMode } from "@/lib/analyze/input-mode";

test.each([
  [undefined, "analyze"],
  ["unknown", "analyze"],
  ["ja", "ja"],
  ["chat", "chat"],
  [["chat", "ja"], "chat"],
] as const)("parses mode %j as %s", (raw, mode) => {
  expect(parseInputMode(raw)).toBe(mode);
});
