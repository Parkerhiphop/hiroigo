import { describe, expect, test } from "vitest";

import type {
  AiAudioRequest,
  AiCompletion,
  AiCompletionRequest,
  AiProvider,
  AiUsage,
} from "@/lib/ai/provider";
import { fakeInterviewRewrite } from "@/lib/interview/fake-rewrite";
import { orchestrateInterviewRewrite } from "@/lib/interview/orchestrate";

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
  inputTokens: 2,
  outputTokens: 3,
};

const draft = {
  questionJa: "自己紹介をお願いします",
  questionZh: "請簡單自我介紹",
  currentJa: "",
  draft: "請自我介紹",
  targetSeconds: 60,
};

describe("orchestrateInterviewRewrite", () => {
  test("logs the call and stores a valid rewrite", async () => {
    const provider = new ScriptedProvider([
      { ok: true, text: JSON.stringify(fakeInterviewRewrite("請自我介紹", 60)), usage },
    ]);
    const logged: Array<AiUsage | null> = [];
    let stored = 0;
    const result = await orchestrateInterviewRewrite({
      provider,
      draft,
      log: async (entry) => {
        logged.push(entry);
      },
      store: async () => {
        stored += 1;
        return "source-1";
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.sourceId).toBe("source-1");
    expect(logged).toEqual([usage]);
    expect(stored).toBe(1);
    expect(provider.requests[0]?.task).toBe("interview_rewrite");
  });

  test("retries once when the first payload is not the schema", async () => {
    const provider = new ScriptedProvider([
      { ok: true, text: "not json", usage },
      { ok: true, text: JSON.stringify(fakeInterviewRewrite("請自我介紹", 60)), usage },
    ]);
    const logged: Array<AiUsage | null> = [];
    const result = await orchestrateInterviewRewrite({
      provider,
      draft,
      log: async (entry) => {
        logged.push(entry);
      },
      store: async () => "source-2",
    });
    expect(result.ok).toBe(true);
    expect(logged).toHaveLength(2);
    expect(provider.requests[1]?.user).toContain("Validation issues");
  });
});
