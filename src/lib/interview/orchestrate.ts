import { extractJsonText } from "@/lib/ai/parse";
import type { AiProvider, AiUsage } from "@/lib/ai/provider";

import { interviewRewriteUserPrompt, INTERVIEW_REWRITE_SYSTEM_PROMPT } from "./prompt";
import {
  INTERVIEW_REWRITE_JSON_SCHEMA,
  interviewRewriteResponseSchema,
  type InterviewRewriteResponse,
} from "./schema";

const VALIDATION_MESSAGE = "AI 的回應格式不對，已再試一次仍然失敗。請稍後再試。";
const STORE_MESSAGE = "話稿沒有存下來。請再試一次。";

export type RewriteDraft = {
  questionJa: string;
  questionZh: string;
  currentJa: string;
  draft: string;
  targetSeconds: number;
};

export async function orchestrateInterviewRewrite(input: {
  provider: AiProvider;
  draft: RewriteDraft;
  log: (usage: AiUsage | null) => Promise<void>;
  store: (output: InterviewRewriteResponse) => Promise<string | null>;
}): Promise<
  | { ok: true; sourceId: string; output: InterviewRewriteResponse }
  | { ok: false; message: string }
> {
  let user = interviewRewriteUserPrompt(input.draft);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const completion = await input.provider.complete({
      system: INTERVIEW_REWRITE_SYSTEM_PROMPT,
      user,
      jsonSchema: INTERVIEW_REWRITE_JSON_SCHEMA as unknown as Record<string, unknown>,
      model: input.provider.model,
      task: "interview_rewrite",
    });
    await input.log(completion.usage);
    if (!completion.ok) return { ok: false, message: completion.message };

    const parsed = parseRewrite(completion.text);
    if (parsed.ok) {
      const sourceId = await input.store(parsed.data);
      if (!sourceId) return { ok: false, message: STORE_MESSAGE };
      return { ok: true, sourceId, output: parsed.data };
    }
    if (attempt === 0) {
      user = [
        "The previous JSON failed validation. Return one JSON object matching the schema. Do not add markdown.",
        "Validation issues:",
        ...parsed.issues.slice(0, 12).map((issue) => `- ${issue}`),
        "Previous output:",
        completion.text.slice(0, 6000),
        "Original request:",
        interviewRewriteUserPrompt(input.draft),
      ].join("\n");
    }
  }
  return { ok: false, message: VALIDATION_MESSAGE };
}

function parseRewrite(
  raw: string,
): { ok: true; data: InterviewRewriteResponse } | { ok: false; issues: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(extractJsonText(raw));
  } catch {
    return { ok: false, issues: ["Response is not JSON."] };
  }
  const parsed = interviewRewriteResponseSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 12).map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "response";
        return `${path}: ${issue.message}`;
      }),
    };
  }
  return { ok: true, data: parsed.data };
}
