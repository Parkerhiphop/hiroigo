import { describe, expect, test } from "vitest";

import { estimateGeminiTtsCost } from "@/lib/tts/cost";
import { engineMessage } from "@/lib/tts/engine-message";
import { fallbackReason } from "@/lib/tts/fallback";
import {
  capAllows,
  dailyTtsCharCap,
  dailyTtsCharCapForRequest,
  DAILY_TTS_CHAR_CAP,
} from "@/lib/tts/limits";
import { buildTtsPlan } from "@/lib/tts/plan";

describe("tts cost and fallback", () => {
  test("estimates Flash-Lite TTS from characters and audio duration", () => {
    const cost = estimateGeminiTtsCost(20, 10_000);
    expect(cost.inputTokens).toBe(20);
    expect(cost.outputTokens).toBe(250);
    expect(cost.estCost).toBeCloseTo(0.00151, 6);
    expect(estimateGeminiTtsCost(10, null).outputTokens).toBeNull();
  });

  test("uses the daily cap constant unless the env override is a whole number", () => {
    expect(dailyTtsCharCap({ TTS_DAILY_CHAR_CAP: "" })).toBe(DAILY_TTS_CHAR_CAP);
    expect(dailyTtsCharCap({ TTS_DAILY_CHAR_CAP: "500" })).toBe(500);
    expect(dailyTtsCharCap({ TTS_DAILY_CHAR_CAP: "0" })).toBe(0);
    expect(dailyTtsCharCap({ TTS_DAILY_CHAR_CAP: "nope" })).toBe(DAILY_TTS_CHAR_CAP);
    expect(
      dailyTtsCharCapForRequest(
        { TTS_ALLOW_FAKE: "1", NODE_ENV: "development", TTS_DAILY_CHAR_CAP: "100" },
        "10",
      ),
    ).toBe(10);
    expect(
      dailyTtsCharCapForRequest({ TTS_ALLOW_FAKE: "1", NODE_ENV: "production" }, "10"),
    ).toBe(DAILY_TTS_CHAR_CAP);
    expect(
      dailyTtsCharCapForRequest({ TTS_ALLOW_FAKE: "1", NODE_ENV: "development" }, "nope"),
    ).toBe(DAILY_TTS_CHAR_CAP);
    expect(capAllows(100, 50, 150)).toBe(true);
    expect(capAllows(100, 51, 150)).toBe(false);
  });

  test("maps transport failures onto a visible fallback", () => {
    expect(
      fallbackReason({
        offline: true,
        httpStatus: null,
        networkError: false,
        unplayable: false,
      }),
    ).toBe("offline");
    expect(
      fallbackReason({
        offline: false,
        httpStatus: 503,
        networkError: false,
        unplayable: false,
      }),
    ).toBe("unavailable");
    expect(
      fallbackReason({
        offline: false,
        httpStatus: 429,
        networkError: false,
        unplayable: false,
      }),
    ).toBe("limited");
    expect(
      fallbackReason({
        offline: false,
        httpStatus: 200,
        networkError: false,
        unplayable: false,
      }),
    ).toBeNull();
    expect(engineMessage({ engine: "ai", reason: null })).toBe("正在使用 AI 語音。");
    expect(engineMessage({ engine: "browser", reason: "offline" })).toBe(
      "目前離線，改用瀏覽器語音。",
    );
    expect(engineMessage({ engine: "browser", reason: "limited" })).toContain("上限");
  });

  test("shows pending characters before a bulk generation", () => {
    const plan = buildTtsPlan({
      items: [
        { hash: "a", chars: 10 },
        { hash: "b", chars: 4 },
      ],
      found: new Set(["a"]),
      used: 100,
      cap: 200,
      canGenerate: true,
    });
    expect(plan.totalChars).toBe(14);
    expect(plan.pendingIndexes).toEqual([1]);
    expect(plan.pendingChars).toBe(4);
    expect(plan.remainingChars).toBe(100);
  });
});
