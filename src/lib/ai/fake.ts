import { isWordList } from "@/lib/analyze/sentence";
import { tokenizeWithLexicon } from "@/lib/tokenize/fake";
import { normalizeReading } from "@/lib/cards/dedupe";
import { FAKE_TRANSCRIPT, fakeInterviewRewrite } from "@/lib/interview/fake-rewrite";
import { isLookupQuery } from "@/lib/lookup/rank";

import { fakeTranslation } from "./fixtures";
import { ANALYZE_MISSES_MARK, TRANSLATE_INPUT_MARK } from "./prompt";

import type { AnalyzeResponse } from "./schema";
import type {
  AiAudioRequest,
  AiCompletion,
  AiCompletionRequest,
  AiProvider,
} from "./provider";

type FakeAnalyzeLog = { count: number; inputs: string[] };

const fakeCallState = globalThis as {
  __hiroigoFakeAnalyzeByActor?: Map<string, FakeAnalyzeLog>;
};

function logs(): Map<string, FakeAnalyzeLog> {
  fakeCallState.__hiroigoFakeAnalyzeByActor ??= new Map();
  return fakeCallState.__hiroigoFakeAnalyzeByActor;
}

export function fakeAnalyzeCallCount(actor = ""): number {
  return logs().get(actor)?.count ?? 0;
}

export function fakeAnalyzeInputs(actor = ""): readonly string[] {
  return logs().get(actor)?.inputs ?? [];
}

export function resetFakeAnalyzeCalls(actor = ""): void {
  logs().set(actor, { count: 0, inputs: [] });
}

export class FakeAiProvider implements AiProvider {
  readonly id = "fake";
  readonly model = "fake";

  async complete(request: AiCompletionRequest): Promise<AiCompletion> {
    if (request.task === "interview_rewrite") {
      const draft = draftFromRewritePrompt(request.user);
      const seconds = secondsFromRewritePrompt(request.user);
      return {
        ok: true,
        text: JSON.stringify(fakeInterviewRewrite(draft, seconds)),
        usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
      };
    }
    if (request.task === "translate") {
      const input = request.user.startsWith(TRANSLATE_INPUT_MARK)
        ? request.user.slice(TRANSLATE_INPUT_MARK.length)
        : request.user.slice(
            request.user.lastIndexOf("Original input:\n") + "Original input:\n".length,
          );
      const usage = {
        provider: this.id,
        model: this.model,
        inputTokens: 0,
        outputTokens: 0,
      };
      return input === "失敗測試"
        ? { ok: false, message: "AI 暫時沒有回應，請再試一次。", usage }
        : { ok: true, text: JSON.stringify(fakeTranslation(input)), usage };
    }
    const actor = request.actor ?? "";
    const current = logs().get(actor) ?? { count: 0, inputs: [] };
    logs().set(actor, {
      count: current.count + 1,
      inputs: [...current.inputs, request.user].slice(-40),
    });
    if (request.task === "dictionary_card") {
      const { writing } = JSON.parse(request.user) as { writing: string };
      const usage = {
        provider: this.id,
        model: this.model,
        inputTokens: 0,
        outputTokens: 0,
      };
      if (writing === "失敗測試") return { ok: false, message: "解析沒有成功。", usage };
      const card =
        writing === "忖度"
          ? {
              meaningZh: "揣測、體察（別人的意思）",
              snippet: "相手の意向を忖度した。",
              translation: "揣測了對方的意向。",
            }
          : {
              meaningZh: `「${writing}」的意思`,
              snippet: `「${writing}」という言葉を使った。`,
              translation: `用了「${writing}」這個詞。`,
            };
      return { ok: true, text: JSON.stringify(card), usage };
    }
    if (request.user.startsWith(ANALYZE_MISSES_MARK)) {
      return {
        ok: true,
        text: JSON.stringify(fakeUnmatchedAnalyze(request.user)),
        usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
      };
    }
    const input = request.user.replace(/^Analyze this input:\n\n/, "");
    if (input.trim() === "失敗測試") {
      return {
        ok: false,
        message: "解析沒有成功。",
        usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
      };
    }
    return {
      ok: true,
      text: JSON.stringify(fakeAnalyzeOutput(input)),
      usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
    };
  }

  async transcribe(request: AiAudioRequest): Promise<AiCompletion> {
    void request.mimeType;
    return {
      ok: true,
      text: FAKE_TRANSCRIPT,
      usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
    };
  }
}

function draftFromRewritePrompt(user: string): string {
  const marker = "Draft to rewrite:\n";
  const index = user.lastIndexOf(marker);
  return index >= 0 ? user.slice(index + marker.length) : user;
}

function secondsFromRewritePrompt(user: string): number {
  const match = /^Target seconds:\s*(\d+)/.exec(user);
  return match ? Number(match[1]) : 60;
}

export function fakeAnalyzeOutput(input: string): AnalyzeResponse {
  const trimmed = input.trim();
  if (
    isLookupQuery(trimmed) &&
    /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(trimmed)
  ) {
    return fakeWordLookup(trimmed);
  }
  const wordList =
    !/[。！？!?]/u.test(trimmed) &&
    (isLookupQuery(trimmed) || isWordList(trimmed, tokenizeWithLexicon(trimmed)));
  const correction = trimmed.includes("見ましたでした")
    ? {
        original: "見ましたでした",
        corrected: "見ました",
        reasonZh: "過去丁寧形「ました」後面不再加「でした」。",
      }
    : trimmed.includes("見るました")
      ? {
          original: "見るました",
          corrected: "見ました",
          reasonZh: "用連用形接「ました」。",
        }
      : null;
  const summary = `解析完成：${trimmed.slice(0, 80)}`;
  if (trimmed === "認識を合わせる") {
    return {
      result: {
        summaryZh: summary,
        translationZh: "對齊彼此的認知。",
        words: [
          {
            surface: "認識",
            reading: "にんしき",
            partOfSpeech: "名詞",
            meaningZh: "認知",
            baseForm: "認識",
            baseReading: "にんしき",
            inflection: "",
          },
          {
            surface: "合わせる",
            reading: "あわせる",
            partOfSpeech: "動詞",
            meaningZh: "使一致、對齊",
            baseForm: "合わせる",
            baseReading: "あわせる",
            inflection: "",
          },
        ],
        grammarPoints: [],
        corrections: [],
        register: { label: "不適用", noteZh: "" },
      },
      suggestedCards: [
        {
          type: "sentence",
          lemma: "",
          reading: "",
          pattern: "",
          text: trimmed,
          meaningZh: "對齊彼此的認知。",
          notes: "",
          tags: [],
          snippet: "",
          translation: "",
          contextNote: "",
        },
      ],
    };
  }
  const listWords = trimmed.split(/[、，,／/\s]+/u).filter(Boolean);
  if (wordList && listWords.length > 1 && listWords.every((word) => word.length <= 80)) {
    return {
      result: {
        summaryZh: summary,
        translationZh: "",
        words: listWords.slice(0, 40).map((word) => ({
          surface: word,
          reading: readingFor(word),
          partOfSpeech: "名詞",
          meaningZh: meaningFor(word),
          baseForm: word,
          baseReading: readingFor(word),
          inflection: "",
        })),
        grammarPoints: [],
        corrections: [],
        register: { label: "不適用", noteZh: "" },
      },
      suggestedCards: [],
    };
  }
  return {
    result: {
      summaryZh: summary || "解析完成。",
      translationZh: wordList
        ? ""
        : trimmed.includes("振り替えて")
          ? "請人把班機改到明天了，但我不能去。"
          : "昨天看了電影。",
      words: [
        {
          surface: "生物",
          reading: "せいぶつ",
          partOfSpeech: "名詞",
          meaningZh: "生物",
          baseForm: "生物",
          baseReading: "せいぶつ",
          inflection: "",
        },
        {
          surface: "は",
          reading: "は",
          partOfSpeech: "助詞",
          meaningZh: "提示主題",
          baseForm: "は",
          baseReading: "は",
          inflection: "",
        },
        ...(trimmed.includes("振り替えて")
          ? [
              {
                surface: "振り替えて",
                reading: "ふりかえて",
                partOfSpeech: "動詞",
                meaningZh: "改換、調換",
                baseForm: "振り替える",
                baseReading: "ふりかえる",
                inflection: "て形",
              },
            ]
          : []),
      ],
      grammarPoints: wordList
        ? []
        : [
            {
              surface: trimmed.includes("わけにはいかない")
                ? "わけにはいかない"
                : "わけにもいかない",
              pattern: "〜わけにはいかない",
              meaningZh: "礙於情理，不能做某事",
              noteZh:
                "口語常把「は」說成「も」。這個句型表達受情理、社會責任或道德上的理由所限制，即使有能力做某事，仍然不能那樣做。",
            },
          ],
      corrections: correction ? [correction] : [],
      register: wordList
        ? { label: "不適用", noteZh: "" }
        : { label: "丁寧語", noteZh: "使用了「です・ます」。" },
    },
    suggestedCards:
      wordList || trimmed.length > 4000
        ? []
        : [
            {
              type: "sentence",
              lemma: "",
              reading: "",
              pattern: "",
              text: correction
                ? trimmed.replace(correction.original, correction.corrected)
                : trimmed,
              meaningZh: trimmed.includes("振り替えて")
                ? "請人把班機改到明天了，但我不能去。"
                : "昨天看了電影。",
              notes: "",
              tags: [],
              snippet: "",
              translation: "",
              contextNote: "",
            },
          ],
  };
}

export function fakeUnmatchedAnalyze(prompt: string): AnalyzeResponse {
  const spans = prompt
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter((span) => span.length > 0)
    .slice(0, 8);
  const items = spans.length > 0 ? spans : ["不明"];
  return {
    result: {
      summaryZh: `只補上還沒對到的 ${items.length} 處。`,
      translationZh: "",
      words: items.map((span) => ({
        surface: span,
        reading: readingFor(span),
        partOfSpeech: span.includes("ぐだぐだ") ? "副詞" : "名詞",
        meaningZh: meaningFor(span),
        baseForm: span,
        baseReading: readingFor(span),
        inflection: "",
      })),
      grammarPoints: [],
      corrections: [],
      register: { label: "不適用", noteZh: "" },
    },
    suggestedCards: [],
  };
}

function readingFor(span: string): string {
  if (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(span))
    return normalizeReading(span);
  if (span === "場合") return "ばあい";
  if (span === "欠航") return "けっこう";
  if (span === "振替" || span === "振り替え") return "ふりかえ";
  if (span === "搭乗券") return "とうじょうけん";
  return "よみ";
}

function meaningFor(span: string): string {
  if (span.includes("ぐだぐだ")) return "拖拖拉拉、不乾脆";
  if (span === "場合") return "場合、情況";
  if (span === "欠航") return "停飛、取消航班";
  if (span === "振替" || span === "振り替え") return "改換、調換";
  if (span === "搭乗券") return "登機證";
  return `「${span}」`;
}

function fakeWordLookup(word: string): AnalyzeResponse {
  const reading = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(word)
    ? normalizeReading(word)
    : "よみ";
  return {
    result: {
      summaryZh: `解析完成：${word}`,
      translationZh: "",
      words: [
        {
          surface: word,
          reading,
          partOfSpeech: "副詞",
          meaningZh: "拖拖拉拉、不乾脆",
          baseForm: word,
          baseReading: reading,
          inflection: "",
        },
        {
          surface: "は",
          reading: "は",
          partOfSpeech: "助詞",
          meaningZh: "提示主題",
          baseForm: "は",
          baseReading: "は",
          inflection: "",
        },
      ],
      grammarPoints: [],
      corrections: [],
      register: { label: "不適用", noteZh: "" },
    },
    suggestedCards: [],
  };
}
