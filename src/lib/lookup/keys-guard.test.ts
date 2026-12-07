import { expect, test } from "vitest";

import { isImeKey } from "@/lib/lookup/keys-guard";

test.each([
  { key: "Enter", isComposing: true },
  { key: "Enter", keyCode: 229 },
  { key: "Enter", nativeEvent: { isComposing: true } },
])("recognizes an IME key event (%j)", (event) => {
  expect(isImeKey(event)).toBe(true);
});

test("allows an ordinary Enter", () => {
  const event = { key: "Enter", keyCode: 13 };
  expect(isImeKey(event)).toBe(false);
});
