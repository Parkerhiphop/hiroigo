export type AnswerLang = "ja" | "en";
export type CreatedBy = "manual" | "ai" | "import";

export type InterviewVersionView = {
  id: string;
  lang: AnswerLang;
  script: string;
  keywords: string;
  note: string;
  isCurrent: boolean;
  createdBy: CreatedBy;
  createdAt: string;
};

export type InterviewQuestionView = {
  id: string;
  category: string;
  textJa: string;
  textZh: string;
  keywords: string;
  sortOrder: number;
  updatedAt: string;
  versions: InterviewVersionView[];
};

export type FormState =
  { status: "ok"; message: string } | { status: "error"; message: string } | null;

export type RewriteChange = {
  summaryZh: string;
  reasonZh: string;
};

export type RewriteState =
  | {
      status: "ok";
      sourceId: string;
      draft: string;
      targetSeconds: number;
      inputLanguage: "zh" | "ja" | "mixed" | "en";
      faithfulJa: string;
      scriptJa: string;
      keywords: string;
      estimatedSeconds: number;
      changes: RewriteChange[];
    }
  | { status: "error"; message: string }
  | null;

export type ImportState =
  | { status: "ok"; questionsCreated: number; versionsCreated: number }
  | { status: "error"; message: string }
  | null;

export const CREATED_BY_LABEL: Record<CreatedBy, string> = {
  manual: "手動",
  ai: "AI",
  import: "匯入",
};
