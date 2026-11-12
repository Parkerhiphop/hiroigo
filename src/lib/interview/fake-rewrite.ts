import type { InterviewRewriteResponse } from "@/lib/interview/schema";

export const FAKE_TRANSCRIPT = "請用一分鐘介紹自己，我是全端工程師。";

export const FAKE_INTERVIEW_SCRIPT = "はじめまして。本日はよろしくお願いします。";

const TRADITIONAL_HINT = /[請這為麼與們說個後從對會點題體國門開關]/;

/** Enough for the fake provider. Kana marks Japanese; a Traditional hint marks Chinese. */
export function draftLanguage(draft: string): "zh" | "ja" | "mixed" | "en" {
  const kana = /[\u3040-\u30ff]/.test(draft);
  const traditional = TRADITIONAL_HINT.test(draft);
  const han = /[\u4e00-\u9fff]/.test(draft);
  if (kana && traditional) return "mixed";
  if (kana) return "ja";
  if (han || traditional) return "zh";
  return "en";
}

export function fakeInterviewRewrite(
  draft: string,
  targetSeconds: number,
): InterviewRewriteResponse {
  const language = draftLanguage(draft);
  const seconds = Math.max(1, Math.min(600, Math.round(targetSeconds) || 60));
  return {
    result: {
      inputLanguage: language,
      faithfulJa:
        language === "zh" || language === "mixed" ? "はじめまして。面接の練習です。" : "",
      scriptJa: FAKE_INTERVIEW_SCRIPT,
      estimatedSeconds: seconds,
      keywords: "面接\n→ 自己紹介",
      changes: [
        {
          summaryZh: "改成面試時說得出口的丁寧語。",
          reasonZh: "原稿比較口語，面接要先打招呼再進入內容。",
        },
      ],
    },
    suggestedCards: [],
  };
}
