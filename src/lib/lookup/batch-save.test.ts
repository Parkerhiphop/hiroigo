import { expect, test } from "vitest";
import { runBatchSave, batchResultText } from "./batch-save";

test("runs sequentially, skips non-saves and errors, and reports totals", async () => {
  const calls: string[] = [];
  let active = 0;
  const result = await runBatchSave(
    ["added", "duplicate", "multiple", "missing", "manual", "error", "throw"],
    async (id) => {
      expect(++active).toBe(1);
      calls.push(id);
      await Promise.resolve();
      active--;
      if (id === "throw") throw new Error("failed");
      if (id === "multiple" || id === "missing") return "skipped";
      if (id === "manual" || id === "error" || id === "added") return id;
      return "duplicate";
    },
    () => false,
    () => {},
  );
  expect(calls).toEqual([
    "added",
    "duplicate",
    "multiple",
    "missing",
    "manual",
    "error",
    "throw",
  ]);
  expect(result).toEqual({ saved: 2, skipped: 5 });
  expect(batchResultText(result)).toBe(
    "已收藏 2 個。5 個要自己選：有多個意思或字典查不到。",
  );
});

test("stops before sending the next item", async () => {
  let stopped = false;
  const result = await runBatchSave(
    ["a", "b", "c"],
    async () => {
      stopped = true;
      return "added";
    },
    () => stopped,
    () => {},
  );
  expect(result).toEqual({ saved: 1, skipped: 0 });
});
