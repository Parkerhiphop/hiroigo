import { describe, expect, test } from "vitest";

import { fakeAnalyzeOutput } from "@/lib/ai/fake";
import { orchestrateAnalyze } from "@/lib/ai/orchestrate";
import type {
  AiAudioRequest,
  AiCompletion,
  AiCompletionRequest,
  AiProvider,
  AiUsage,
} from "@/lib/ai/provider";

class ScriptedProvider implements AiProvider {
  readonly id = "fake";
  readonly model = "fake";
  readonly requests: AiCompletionRequest[] = [];

  constructor(private readonly results: AiCompletion[]) {}

  async complete(request: AiCompletionRequest): Promise<AiCompletion> {
    this.requests.push(request);
    const next = this.results[this.requests.length - 1];
    if (!next) throw new Error("no scripted result");
    return next;
  }

  async transcribe(request: AiAudioRequest): Promise<AiCompletion> {
    void request.mimeType;
    return { ok: false, message: "not used", usage: null };
  }
}

const usage: AiUsage = {
  provider: "fake",
  model: "fake",
  inputTokens: 3,
  outputTokens: 4,
};

function ok(text: string): AiCompletion {
  return { ok: true, text, usage };
}

describe("orchestrateAnalyze", () => {
  test("logs one call and stores the response when the first payload is valid", async () => {
    const provider = new ScriptedProvider([
      ok(JSON.stringify(fakeAnalyzeOutput("生物"))),
    ]);
    const logs: Array<AiUsage | null> = [];
    let stored = 0;
    const result = await orchestrateAnalyze({
      provider,
      text: "生物",
      lookupSavedCards: async () => new Map(),
      log: async (entry) => {
        logs.push(entry);
      },
      store: async () => {
        stored += 1;
        return "source-1";
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.view.sourceId).toBe("source-1");
    expect(provider.requests).toHaveLength(1);
    expect(logs).toEqual([usage]);
    expect(stored).toBe(1);
  });

  test("retries once after a validation failure and keeps both usage logs", async () => {
    const provider = new ScriptedProvider([
      ok("not-json"),
      ok(JSON.stringify(fakeAnalyzeOutput("生物"))),
    ]);
    const logs: Array<AiUsage | null> = [];
    const result = await orchestrateAnalyze({
      provider,
      text: "生物",
      lookupSavedCards: async () => new Map(),
      log: async (entry) => {
        logs.push(entry);
      },
      store: async () => "source-2",
    });
    expect(result.ok).toBe(true);
    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]?.user).toContain("not-json");
    expect(provider.requests[1]?.user).toContain("生物");
    expect(logs).toHaveLength(2);
  });

  test("does not store a source when both attempts fail validation", async () => {
    const provider = new ScriptedProvider([ok("{"), ok("still bad")]);
    let stored = 0;
    const result = await orchestrateAnalyze({
      provider,
      text: "生物",
      lookupSavedCards: async () => new Map(),
      log: async () => {},
      store: async () => {
        stored += 1;
        return "nope";
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("再試一次");
    expect(stored).toBe(0);
    expect(provider.requests).toHaveLength(2);
  });

  test("does not retry a transport failure", async () => {
    const provider = new ScriptedProvider([
      { ok: false, message: "AI 連線失敗。請再試一次。", usage: null },
    ]);
    const logs: Array<AiUsage | null> = [];
    const result = await orchestrateAnalyze({
      provider,
      text: "生物",
      lookupSavedCards: async () => new Map(),
      log: async (entry) => {
        logs.push(entry);
      },
      store: async () => "source",
    });
    expect(result.ok).toBe(false);
    expect(provider.requests).toHaveLength(1);
    expect(logs).toEqual([null]);
  });
});

test("normalizes Japanese fields before storage and saved-card matching", async () => {
  const old = "傳染病";
  const modern = "伝染病";
  const output = fakeAnalyzeOutput(old);
  const word = {
    surface: old,
    baseForm: old,
    meaningZh: old,
    reading: "でんせんびょう",
    baseReading: "でんせんびょう",
    partOfSpeech: "名詞",
    inflection: "",
  };
  output.result = {
    ...output.result,
    summaryZh: old,
    translationZh: old,
    words: [word],
    grammarPoints: [{ surface: old, pattern: old, meaningZh: old, noteZh: old }],
    corrections: [{ original: old, corrected: old, reasonZh: old }],
    register: { label: "丁寧語", noteZh: old },
  };
  output.suggestedCards = [
    {
      type: "sentence",
      lemma: old,
      pattern: old,
      text: old,
      snippet: old,
      reading: "",
      tags: [],
      meaningZh: old,
      notes: old,
      translation: old,
      contextNote: old,
    },
  ];
  const expected = {
    result: {
      ...output.result,
      words: [{ ...word, surface: modern, baseForm: modern }],
      grammarPoints: [{ ...output.result.grammarPoints[0], pattern: modern }],
      corrections: [{ original: modern, corrected: modern, reasonZh: old }],
    },
    suggestedCards: [
      {
        ...output.suggestedCards[0],
        lemma: modern,
        pattern: modern,
        text: modern,
        snippet: modern,
      },
    ],
  };
  expect(
    await orchestrateAnalyze({
      provider: new ScriptedProvider([ok(JSON.stringify(output))]),
      text: modern,
      lookupSavedCards: async (response) => {
        expect(response).toMatchObject(expected);
        return new Map();
      },
      store: async (response) => {
        expect(response).toMatchObject(expected);
        return "source";
      },
      log: async () => {},
    }),
  ).toMatchObject({ ok: true });
});
