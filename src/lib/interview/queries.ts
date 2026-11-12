import "server-only";

import type {
  CreatedBy,
  InterviewQuestionView,
  InterviewVersionView,
} from "@/lib/interview/types";
import { createClient } from "@/lib/supabase/server";

export async function listInterviewQuestions(): Promise<{
  questions: InterviewQuestionView[];
  error: string | null;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("interview_question")
    .select("id, category, text_ja, text_zh, keywords, sort_order, updated_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error || !data) return { questions: [], error: "題庫沒有載入成功。" };
  if (data.length === 0) return { questions: [], error: null };

  const { data: versionRows, error: versionError } = await supabase
    .from("interview_answer_version")
    .select(
      "id, question_id, lang, script, keywords, note, is_current, created_by, created_at",
    )
    .in(
      "question_id",
      data.map((row) => row.id),
    )
    .order("created_at", { ascending: false });
  if (versionError) return { questions: [], error: "題庫沒有載入成功。" };

  const byQuestion = new Map<string, InterviewVersionView[]>();
  for (const row of versionRows ?? []) {
    const view = toVersion(row);
    if (!view) continue;
    const list = byQuestion.get(row.question_id) ?? [];
    list.push(view);
    byQuestion.set(row.question_id, list);
  }

  return {
    questions: data.map((row) => ({
      id: row.id,
      category: row.category,
      textJa: row.text_ja,
      textZh: row.text_zh,
      keywords: row.keywords,
      sortOrder: row.sort_order,
      updatedAt: row.updated_at,
      versions: byQuestion.get(row.id) ?? [],
    })),
    error: null,
  };
}

function toVersion(row: {
  lang: string;
  created_by: string;
  id: string;
  script: string;
  keywords: string;
  note: string;
  is_current: boolean;
  created_at: string;
}): InterviewVersionView | null {
  if (row.lang !== "ja" && row.lang !== "en") return null;
  if (!isCreatedBy(row.created_by)) return null;
  return {
    id: row.id,
    lang: row.lang,
    script: row.script,
    keywords: row.keywords,
    note: row.note,
    isCurrent: row.is_current,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function isCreatedBy(value: string): value is CreatedBy {
  return value === "manual" || value === "ai" || value === "import";
}
