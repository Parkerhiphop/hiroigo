import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import { isFakeAiEnabled, readGeminiApiKey, readServerEnv } from "@/lib/ai/env";

describe("readGeminiApiKey", () => {
  test("returns a trimmed key and ignores blanks", () => {
    expect(readGeminiApiKey({ GEMINI_API_KEY: "  abc  " })).toBe("abc");
    expect(readGeminiApiKey({ GEMINI_API_KEY: "   " })).toBeNull();
    expect(readGeminiApiKey({})).toBeNull();
  });

  test("reads through bracket access so the Workers build cannot inline the secret", () => {
    const source = readFileSync(new URL("./env.ts", import.meta.url), "utf8");
    expect(source).toContain("env[name]");
    expect(source).not.toContain("process.env.GEMINI_API_KEY");
    expect(readServerEnv({ GEMINI_API_KEY: "secret" }, "GEMINI_API_KEY")).toBe("secret");
  });
});

describe("isFakeAiEnabled", () => {
  test("is on only outside production", () => {
    expect(isFakeAiEnabled({ E2E_AI_FAKE: "1", NODE_ENV: "development" })).toBe(true);
    expect(isFakeAiEnabled({ E2E_AI_FAKE: "1", NODE_ENV: "test" })).toBe(true);
    expect(isFakeAiEnabled({ E2E_AI_FAKE: "1", NODE_ENV: "production" })).toBe(false);
    expect(isFakeAiEnabled({ E2E_AI_FAKE: "0", NODE_ENV: "development" })).toBe(false);
  });
});
