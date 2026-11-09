import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

describe("tts sample script", () => {
  test("targets Gemini Flash-Lite and includes mixed 就活 lines", () => {
    const source = readFileSync("scripts/tts-samples.mjs", "utf8");
    expect(source).toContain("gemini-3.8-flash-lite-tts");
    expect(source).toContain("generativelanguage.googleapis.com/v1beta/interactions");
    expect(source).toContain("Kafka");
    expect(source).toContain("React");
    expect(source).toContain("AWS");
    const block = source.slice(source.indexOf("const sentences"), source.indexOf("];"));
    const count = block.split("\n").filter((line) => line.trim().startsWith('"')).length;
    expect(count).toBe(10);
  });
});
