import { expect, test } from "vitest";
import { parseFocus } from "./focus";

test("recognizes looked=1 including the first array value", () => {
  expect(parseFocus({ looked: "1" })).toEqual({ looked: true });
  expect(parseFocus({ looked: ["1", "0"] })).toEqual({ looked: true });
  expect(parseFocus({ looked: "0" })).toBeNull();
  expect(parseFocus({ level: "2" })).toEqual({ level: 2 });
});
