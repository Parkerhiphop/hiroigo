import { toJapaneseKanji } from "@/lib/kanji/japanese";

import {
  ANALYZE_RESPONSE_JSON_SCHEMA,
  TRANSLATE_RESPONSE_JSON_SCHEMA,
  translateResponseSchema,
  type AnalyzeResponse,
  type TranslateResponse,
} from "./schema";
import {
  parseAiResponse,
  parseAnalyzeResponse,
  repairUserPrompt,
  type ParseResult,
} from "./parse";
import {
  ANALYZE_SYSTEM_PROMPT,
  ANALYZE_MISSES_MARK,
  analyzeUserPrompt,
  TRANSLATE_SYSTEM_PROMPT,
  translateUserPrompt,
} from "./prompt";
import type { AiCompletionRequest, AiProvider, AiUsage } from "./provider";
import {
  toAnalyzeView,
  toTranslateView,
  type AnalyzeView,
  type TranslateView,
} from "./view";

const VALIDATION_MESSAGE = "AI 的回應格式不對，已再試一次仍然失敗。請稍後再試。";

type OrchestrateInput<Output> = {
  provider: AiProvider;
  text: string;
  actor?: string;
  lookupSavedCards: (response: Output) => Promise<ReadonlyMap<string, string>>;
  log: (usage: AiUsage | null) => Promise<void>;
  store: (output: Output) => Promise<string | null>;
};

type AiResult<View> = { ok: true; view: View } | { ok: false; message: string };

export type OrchestrateResult = AiResult<AnalyzeView>;

export function orchestrateAnalyze(
  input: OrchestrateInput<AnalyzeResponse> & { userPrompt?: string },
): Promise<OrchestrateResult> {
  return orchestrate(input, {
    system: ANALYZE_SYSTEM_PROMPT,
    user: input.userPrompt ?? analyzeUserPrompt(input.text),
    jsonSchema: ANALYZE_RESPONSE_JSON_SCHEMA,
    parse: (raw) => {
      const parsed = parseAnalyzeResponse(raw);
      if (!parsed.ok) return parsed;
      const data = normalizeAnalyzeJapanese(parsed.data);
      if (input.userPrompt?.startsWith(ANALYZE_MISSES_MARK)) {
        data.suggestedCards = [];
        data.result.translationZh = "";
      }
      return { ok: true, data };
    },
    repairInput: input.userPrompt,
    toView: toAnalyzeView,
    storeError: "解析結果沒有存下來。請再試一次。",
  });
}

function normalizeAnalyzeJapanese(response: AnalyzeResponse): AnalyzeResponse {
  return {
    result: {
      ...response.result,
      words: response.result.words.map((word) => ({
        ...word,
        surface: toJapaneseKanji(word.surface),
        baseForm: toJapaneseKanji(word.baseForm),
      })),
      grammarPoints: response.result.grammarPoints.map((point) => ({
        ...point,
        pattern: toJapaneseKanji(point.pattern),
      })),
      corrections: response.result.corrections.map((correction) => ({
        ...correction,
        original: toJapaneseKanji(correction.original),
        corrected: toJapaneseKanji(correction.corrected),
      })),
    },
    suggestedCards: response.suggestedCards.map((card) => ({
      ...card,
      lemma: toJapaneseKanji(card.lemma),
      pattern: toJapaneseKanji(card.pattern),
      text: toJapaneseKanji(card.text),
      snippet: toJapaneseKanji(card.snippet),
    })),
  };
}

export function orchestrateTranslate(
  input: OrchestrateInput<TranslateResponse>,
): Promise<AiResult<TranslateView>> {
  return orchestrate(input, {
    task: "translate",
    system: TRANSLATE_SYSTEM_PROMPT,
    user: translateUserPrompt(input.text),
    jsonSchema: TRANSLATE_RESPONSE_JSON_SCHEMA,
    parse: (raw) => parseAiResponse(raw, translateResponseSchema),
    toView: toTranslateView,
    storeError: "翻譯結果沒有存下來。請再試一次。",
  });
}

async function orchestrate<Output, View>(
  input: OrchestrateInput<Output>,
  config: Pick<AiCompletionRequest, "system" | "user" | "jsonSchema" | "task"> & {
    parse: (raw: string) => ParseResult<Output>;
    toView: (
      sourceId: string,
      output: Output,
      savedCards: ReadonlyMap<string, string>,
    ) => View;
    storeError: string;
    repairInput?: string;
  },
): Promise<AiResult<View>> {
  let user = config.user;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const completion = await input.provider.complete({
      ...(config.task && { task: config.task }),
      system: config.system,
      user,
      jsonSchema: config.jsonSchema,
      model: input.provider.model,
      actor: input.actor,
    });
    await input.log(completion.usage);
    if (!completion.ok) return { ok: false, message: completion.message };

    const parsed = config.parse(completion.text);
    if (parsed.ok) {
      const [sourceId, savedCards] = await Promise.all([
        input.store(parsed.data),
        input.lookupSavedCards(parsed.data),
      ]);
      if (!sourceId) return { ok: false, message: config.storeError };
      return { ok: true, view: config.toView(sourceId, parsed.data, savedCards) };
    }

    if (attempt === 0)
      user = repairUserPrompt(
        config.repairInput ?? input.text,
        completion.text,
        parsed.issues,
      );
  }

  return { ok: false, message: VALIDATION_MESSAGE };
}
