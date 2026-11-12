import { describe, expect, test } from "vitest";

import {
  regenerateDecision,
  regenerateStatusMessage,
  synthesizeChangedSentences,
} from "@/lib/read-aloud/regenerate";
import type { TtsPlan } from "@/lib/tts/plan";

function plan(overrides: Partial<TtsPlan> = {}): TtsPlan {
  return {
    sentences: 2,
    totalChars: 20,
    pendingSentences: 1,
    pendingChars: 8,
    pendingIndexes: [1],
    usedChars: 10,
    cap: 100,
    remainingChars: 90,
    usageKnown: true,
    canGenerate: true,
    ...overrides,
  };
}

describe("regenerate changed sentences", () => {
  test("reuses a cached sentence and only requests the new one", async () => {
    const calls: { url: string; text?: string }[] = [];
    const outcome = await synthesizeChangedSentences(
      "おはようございます。こんにちは。",
      (async (url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          text?: string;
          texts?: string[];
        };
        calls.push({ url: String(url), text: body.text });
        if (String(url).endsWith("/plan")) {
          return Response.json(plan());
        }
        return Response.json({ synthesized: true });
      }) as typeof fetch,
    );
    expect(outcome).toBe("ok");
    expect(calls.map((call) => call.url)).toEqual(["/api/tts/plan", "/api/tts"]);
    expect(calls[1]?.text).toBe("こんにちは。");
  });

  test("saves the decision to skip synthesis when the daily cap is already spent", async () => {
    const calls: string[] = [];
    const outcome = await synthesizeChangedSentences(
      "おはようございます。こんにちは。",
      (async (url) => {
        calls.push(String(url));
        return Response.json(
          plan({
            pendingChars: 8,
            remainingChars: 0,
            pendingSentences: 1,
            pendingIndexes: [1],
          }),
        );
      }) as typeof fetch,
    );
    expect(outcome).toBe("limited");
    expect(calls).toEqual(["/api/tts/plan"]);
    expect(regenerateStatusMessage("limited")).toBe(
      "已達今日 AI 語音字數上限，改用瀏覽器語音。",
    );
  });

  test("does not call the provider when every sentence is already stored", () => {
    expect(
      regenerateDecision(
        plan({ pendingSentences: 0, pendingChars: 0, pendingIndexes: [] }),
      ),
    ).toBe("ok");
    expect(
      regenerateDecision(
        plan({ usageKnown: true, canGenerate: false, remainingChars: 90 }),
      ),
    ).toBe("unavailable");
    expect(regenerateStatusMessage("ok")).toBeNull();
  });
});
