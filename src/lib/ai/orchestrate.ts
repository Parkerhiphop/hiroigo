import { ANALYZE_RESPONSE_JSON_SCHEMA } from "./schema";
import { parseAnalyzeResponse, repairUserPrompt } from "./parse";
import { ANALYZE_SYSTEM_PROMPT, analyzeUserPrompt } from "./prompt";
import type { AiProvider, AiUsage } from "./provider";
import type { AnalyzeResponse } from "./schema";
import { toAnalyzeView, type AnalyzeView } from "./view";

const VALIDATION_MESSAGE = "AI 的回應格式不對，已再試一次仍然失敗。請稍後再試。";
const STORE_MESSAGE = "解析結果沒有存下來。請再試一次。";

export type OrchestrateResult =
  { ok: true; view: AnalyzeView } | { ok: false; message: string };

export async function orchestrateAnalyze(input: {
  provider: AiProvider;
  text: string;
  userPrompt?: string;
  actor?: string;
  lookupSavedKeys: (response: AnalyzeResponse) => Promise<ReadonlySet<string>>;
  log: (usage: AiUsage | null) => Promise<void>;
  store: (output: AnalyzeResponse) => Promise<string | null>;
}): Promise<OrchestrateResult> {
  let user = input.userPrompt ?? analyzeUserPrompt(input.text);
  let lastIssues: string[] = [];
  let lastText = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const completion = await input.provider.complete({
      system: ANALYZE_SYSTEM_PROMPT,
      user,
      jsonSchema: ANALYZE_RESPONSE_JSON_SCHEMA as unknown as Record<string, unknown>,
      model: input.provider.model,
      actor: input.actor,
    });
    await input.log(completion.usage);
    if (!completion.ok) return { ok: false, message: completion.message };

    const parsed = parseAnalyzeResponse(completion.text);
    if (parsed.ok) {
      const [sourceId, savedKeys] = await Promise.all([
        input.store(parsed.data),
        input.lookupSavedKeys(parsed.data),
      ]);
      if (!sourceId) return { ok: false, message: STORE_MESSAGE };
      return { ok: true, view: toAnalyzeView(sourceId, parsed.data, savedKeys) };
    }

    lastIssues = parsed.issues;
    lastText = completion.text;
    if (attempt === 0) user = repairUserPrompt(input.text, lastText, lastIssues);
  }

  return { ok: false, message: VALIDATION_MESSAGE };
}
