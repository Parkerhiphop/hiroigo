import { FAKE_TRANSCRIPT, fakeInterviewRewrite } from "@/lib/interview/fake-rewrite";
import { isLookupQuery } from "@/lib/lookup/rank";

import type { AnalyzeResponse } from "./schema";
import type {
  AiAudioRequest,
  AiCompletion,
  AiCompletionRequest,
  AiProvider,
} from "./provider";

const fakeCallState = globalThis as { __hiroigoFakeAnalyzeCalls?: number };

export function fakeAnalyzeCallCount(): number {
  return fakeCallState.__hiroigoFakeAnalyzeCalls ?? 0;
}

export function resetFakeAnalyzeCalls(): void {
  fakeCallState.__hiroigoFakeAnalyzeCalls = 0;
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
    fakeCallState.__hiroigoFakeAnalyzeCalls = fakeAnalyzeCallCount() + 1;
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
  const summary = `解析完成：${trimmed.slice(0, 80)}`;
  return {
    result: {
      summaryZh: summary || "解析完成。",
      words: [
        {
          surface: "生物",
          reading: "せいぶつ",
          partOfSpeech: "名詞",
          meaningZh: "生物",
          baseForm: "生物",
          inflection: "",
        },
        {
          surface: "は",
          reading: "は",
          partOfSpeech: "助詞",
          meaningZh: "提示主題",
          baseForm: "は",
          inflection: "",
        },
      ],
      grammarPoints: [
        {
          surface: "わけにもいかない",
          pattern: "〜わけにはいかない",
          meaningZh: "礙於情理，不能做某事",
          noteZh: "口語常把「は」說成「も」。",
        },
      ],
      corrections: [
        {
          original: "見ましたでした",
          corrected: "見ました",
          reasonZh: "過去丁寧形「ました」後面不再加「でした」。",
        },
      ],
      register: { label: "丁寧語", noteZh: "使用了「です・ます」。" },
    },
    suggestedCards: [
      {
        type: "vocab",
        lemma: "生物",
        reading: "せいぶつ",
        pattern: "",
        text: "",
        meaningZh: "生物",
        notes: "",
        tags: ["名詞"],
        snippet: "生物学は面白い。",
        translation: "生物學很有趣。",
        contextNote: "",
      },
      {
        type: "grammar",
        lemma: "",
        reading: "",
        pattern: "〜わけにはいかない",
        text: "",
        meaningZh: "礙於情理，不能做某事",
        notes: "否定對方期待時常用。",
        tags: ["N2"],
        snippet: "今さら断るわけにはいかない。",
        translation: "事到如今沒辦法拒絕。",
        contextNote: "",
      },
      {
        type: "sentence",
        lemma: "",
        reading: "",
        pattern: "",
        text: "昨日、映画を見ました。",
        meaningZh: "昨天看了電影。",
        notes: "",
        tags: [],
        snippet: "",
        translation: "",
        contextNote: "",
      },
    ],
  };
}

function fakeWordLookup(word: string): AnalyzeResponse {
  const reading = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(word)
    ? word
    : "よみ";
  return {
    result: {
      summaryZh: `解析完成：${word}`,
      words: [
        {
          surface: word,
          reading,
          partOfSpeech: "副詞",
          meaningZh: "拖拖拉拉、不乾脆",
          baseForm: word,
          inflection: "",
        },
        {
          surface: "は",
          reading: "は",
          partOfSpeech: "助詞",
          meaningZh: "提示主題",
          baseForm: "は",
          inflection: "",
        },
      ],
      grammarPoints: [],
      corrections: [],
      register: { label: "不適用", noteZh: "" },
    },
    suggestedCards: [
      {
        type: "vocab",
        lemma: word,
        reading,
        pattern: "",
        text: "",
        meaningZh: "拖拖拉拉、不乾脆",
        notes: "",
        tags: [],
        snippet: "",
        translation: "",
        contextNote: "",
      },
    ],
  };
}
