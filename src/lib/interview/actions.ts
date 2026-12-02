"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { costForUsage } from "@/lib/ai/gemini";
import type { AiUsage } from "@/lib/ai/provider";
import { resolveAiProvider } from "@/lib/ai/resolve-provider";
import { planImport, type StoredQuestion } from "@/lib/interview/import-plan";
import { orchestrateInterviewRewrite } from "@/lib/interview/orchestrate";
import { parseInterviewFiles } from "@/lib/interview/parse-markdown";
import { estimateReadSeconds } from "@/lib/interview/read-time";
import type { InterviewRewriteResponse } from "@/lib/interview/schema";
import type { FormState, ImportState, RewriteState } from "@/lib/interview/types";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const questionFields = z.object({
  category: z
    .string()
    .trim()
    .max(80)
    .transform((value) => value || "未分類"),
  textJa: z.string().trim().min(1).max(2000),
  textZh: z.string().trim().max(2000),
  keywords: z.string().trim().max(4000),
});

const scriptFields = z.object({
  script: z.string().trim().min(1).max(8000),
  keywords: z.string().trim().max(4000),
  note: z.string().trim().max(500),
});

type AppClient = Awaited<ReturnType<typeof createClient>>;

function refreshBank() {
  revalidatePath("/shukatsu");
  revalidatePath("/shukatsu/import");
}

export async function createQuestion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = questionFields.safeParse(readQuestion(formData));
  if (!parsed.success)
    return { status: "error", message: "請填寫日文題目，並確認欄位長度。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { count } = await supabase
    .from("interview_question")
    .select("id", { count: "exact", head: true })
    .eq("category", parsed.data.category);
  const { error } = await supabase.from("interview_question").insert({
    user_id: userId,
    category: parsed.data.category.replaceAll("求職", "就活"),
    text_ja: parsed.data.textJa,
    text_zh: parsed.data.textZh,
    keywords: parsed.data.keywords,
    sort_order: count ?? 0,
  });
  if (error?.code === "23505") {
    return { status: "error", message: "這個分類裡已經有這一題。" };
  }
  if (error) return { status: "error", message: "題目沒有存成功。" };
  refreshBank();
  return { status: "ok", message: "已新增題目。" };
}

export async function updateQuestion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const parsed = questionFields.safeParse(readQuestion(formData));
  if (!id || !parsed.success)
    return { status: "error", message: "請填寫日文題目，並確認欄位長度。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const { error } = await supabase
    .from("interview_question")
    .update({
      category: parsed.data.category.replaceAll("求職", "就活"),
      text_ja: parsed.data.textJa,
      text_zh: parsed.data.textZh,
      keywords: parsed.data.keywords,
    })
    .eq("id", id);
  if (error?.code === "23505") {
    return { status: "error", message: "這個分類裡已經有這一題。" };
  }
  if (error) return { status: "error", message: "題目沒有更新。" };
  refreshBank();
  return { status: "ok", message: "已更新題目。" };
}

export async function deleteQuestion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { status: "error", message: "找不到這一題。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const { error } = await supabase.from("interview_question").delete().eq("id", id);
  if (error) return { status: "error", message: "題目沒有刪除。" };
  refreshBank();
  return { status: "ok", message: "已刪除題目。" };
}

export async function saveAnswerVersion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const questionId = String(formData.get("questionId") ?? "");
  const lang = String(formData.get("lang") ?? "");
  const parsed = scriptFields.safeParse({
    script: formData.get("script"),
    keywords: formData.get("keywords") ?? "",
    note: formData.get("note") ?? "",
  });
  if (!questionId || (lang !== "ja" && lang !== "en") || !parsed.success) {
    return { status: "error", message: "請寫上話稿。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const { error } = await supabase.from("interview_answer_version").insert({
    question_id: questionId,
    user_id: userId,
    lang,
    script: parsed.data.script,
    keywords: parsed.data.keywords,
    note: parsed.data.note,
    is_current: true,
    created_by: "manual",
  });
  if (error) return { status: "error", message: "話稿沒有存成新版本。" };
  refreshBank();
  return { status: "ok", message: "已存成新的現行版。" };
}

export async function restoreAnswerVersion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { status: "error", message: "找不到這個版本。" };
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };
  const { error } = await supabase
    .from("interview_answer_version")
    .update({ is_current: true })
    .eq("id", id);
  if (error) return { status: "error", message: "沒有還原這個版本。" };
  refreshBank();
  return { status: "ok", message: "已把這個版本設為現行版。" };
}

export async function rewriteInterview(
  _previous: RewriteState,
  formData: FormData,
): Promise<RewriteState> {
  const questionId = String(formData.get("questionId") ?? "");
  const draft = String(formData.get("draft") ?? "").trim();
  const targetSeconds = Number(formData.get("targetSeconds") ?? "60");
  if (!questionId || !draft) return { status: "error", message: "請先寫下或說出草稿。" };
  if ([...draft].length > 8000)
    return { status: "error", message: "草稿最多 8000 個字。" };
  if (!Number.isInteger(targetSeconds) || targetSeconds < 10 || targetSeconds > 180) {
    return { status: "error", message: "目標長度請設在 10 到 180 秒。" };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { data: question, error } = await supabase
    .from("interview_question")
    .select("text_ja, text_zh")
    .eq("id", questionId)
    .maybeSingle();
  if (error || !question) return { status: "error", message: "找不到這一題。" };

  const { data: current } = await supabase
    .from("interview_answer_version")
    .select("script")
    .eq("question_id", questionId)
    .eq("lang", "ja")
    .eq("is_current", true)
    .maybeSingle();

  const resolved = resolveAiProvider();
  if (!resolved.ok) return { status: "error", message: resolved.message };

  const result = await orchestrateInterviewRewrite({
    provider: resolved.provider,
    draft: {
      questionJa: question.text_ja,
      questionZh: question.text_zh,
      currentJa: current?.script ?? "",
      draft,
      targetSeconds,
    },
    log: (usage) =>
      logUsage(
        supabase,
        userId,
        "interview_rewrite",
        usage,
        resolved.provider.id,
        resolved.provider.model,
      ),
    store: (output) => storeInterviewSource(supabase, userId, draft, output),
  });
  if (!result.ok) return { status: "error", message: result.message };
  return {
    status: "ok",
    sourceId: result.sourceId,
    draft,
    targetSeconds,
    inputLanguage: result.output.result.inputLanguage,
    faithfulJa: result.output.result.faithfulJa,
    scriptJa: result.output.result.scriptJa,
    keywords: result.output.result.keywords,
    estimatedSeconds: estimateReadSeconds(result.output.result.scriptJa),
    changes: result.output.result.changes,
  };
}

export async function fillAiVersion(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const questionId = String(formData.get("questionId") ?? "");
  const sourceId = String(formData.get("sourceId") ?? "");
  const targetSeconds = Number(formData.get("targetSeconds") ?? "60");
  const parsed = scriptFields.safeParse({
    script: formData.get("script"),
    keywords: formData.get("keywords") ?? "",
    note: "",
  });
  if (!questionId || !sourceId || !parsed.success) {
    return { status: "error", message: "請先產生話稿，再按填入。" };
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const { data: source } = await supabase
    .from("source")
    .select("id, kind")
    .eq("id", sourceId)
    .maybeSingle();
  if (!source || source.kind !== "interview") {
    return { status: "error", message: "找不到這次 AI 修正。" };
  }

  const note = `AI 修正（目標 ${Number.isInteger(targetSeconds) ? targetSeconds : 60} 秒）`;
  const { error } = await supabase.from("interview_answer_version").insert({
    question_id: questionId,
    user_id: userId,
    lang: "ja",
    script: parsed.data.script,
    keywords: parsed.data.keywords,
    note,
    is_current: true,
    created_by: "ai",
  });
  if (error) return { status: "error", message: "話稿沒有填入。" };
  refreshBank();
  return { status: "ok", message: "已填入，存成新的現行版。" };
}

const importFileSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    text: z.string().max(500_000),
  })
  .array()
  .min(1)
  .max(40);

export async function commitInterviewImport(
  _previous: ImportState,
  formData: FormData,
): Promise<ImportState> {
  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("files") ?? ""));
  } catch {
    return { status: "error", message: "沒有收到 Markdown。" };
  }
  const parsed = importFileSchema.safeParse(payload);
  if (!parsed.success) return { status: "error", message: "檔案太多或太大。" };
  const total = parsed.data.reduce((sum, file) => sum + file.text.length, 0);
  if (total > 1_500_000) return { status: "error", message: "這些檔案加起來太大。" };

  const bank = parseInterviewFiles(parsed.data);
  if (bank.questions.length === 0) {
    return { status: "error", message: "這些檔案裡沒有題目。" };
  }
  const tooLong = bank.questions.find(
    (question) =>
      [...question.category].length > 80 ||
      [...question.textJa].length > 2000 ||
      [...question.textZh].length > 2000,
  );
  if (tooLong) {
    return { status: "error", message: `「${tooLong.textJa}」太長，沒有匯入。` };
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const existing = await loadStoredQuestions(supabase);
  if (!existing) return { status: "error", message: "題庫沒有載入成功。" };
  const writes = planImport(existing, bank.questions);

  let questionsCreated = 0;
  let versionsCreated = 0;
  for (const write of writes) {
    if (write.type === "create") {
      const { data, error } = await supabase
        .from("interview_question")
        .insert({
          user_id: userId,
          category: write.category,
          text_ja: write.textJa,
          text_zh: write.textZh,
          keywords: write.keywords,
          sort_order: write.sortOrder,
        })
        .select("id")
        .single();
      if (error || !data) return { status: "error", message: "有些題目沒有匯入。" };
      questionsCreated += 1;
      const inserted = await insertVersions(supabase, userId, data.id, write.versions);
      if (!inserted) return { status: "error", message: "有些話稿沒有匯入。" };
      versionsCreated += write.versions.length;
      continue;
    }
    const inserted = await insertVersions(
      supabase,
      userId,
      write.questionId,
      write.versions,
    );
    if (!inserted) return { status: "error", message: "有些話稿沒有匯入。" };
    versionsCreated += write.versions.length;
  }
  refreshBank();
  return { status: "ok", questionsCreated, versionsCreated };
}

async function loadStoredQuestions(
  supabase: AppClient,
): Promise<StoredQuestion[] | null> {
  const { data: questions, error } = await supabase
    .from("interview_question")
    .select("id, category, text_ja");
  if (error || !questions) return null;
  if (questions.length === 0) return [];
  const { data: versions, error: versionError } = await supabase
    .from("interview_answer_version")
    .select("id, question_id, lang, script, note, is_current")
    .in(
      "question_id",
      questions.map((question) => question.id),
    );
  if (versionError) return null;
  return questions.map((question) => ({
    id: question.id,
    category: question.category,
    textJa: question.text_ja,
    versions: (versions ?? []).flatMap((version) => {
      if (version.question_id !== question.id) return [];
      if (version.lang !== "ja" && version.lang !== "en") return [];
      return [
        {
          id: version.id,
          lang: version.lang,
          script: version.script,
          note: version.note,
          isCurrent: version.is_current,
        },
      ];
    }),
  }));
}

async function insertVersions(
  supabase: AppClient,
  userId: string,
  questionId: string,
  versions: {
    lang: "ja" | "en";
    script: string;
    keywords: string;
    note: string;
    isCurrent: boolean;
  }[],
): Promise<boolean> {
  for (const version of versions) {
    const { error } = await supabase.from("interview_answer_version").insert({
      question_id: questionId,
      user_id: userId,
      lang: version.lang,
      script: version.script,
      keywords: version.keywords,
      note: version.note.slice(0, 500),
      is_current: version.isCurrent,
      created_by: "import",
    });
    if (error) return false;
  }
  return true;
}

async function logUsage(
  supabase: AppClient,
  userId: string,
  kind: "interview_rewrite" | "transcribe",
  usage: AiUsage | null,
  providerId: string,
  model: string,
): Promise<void> {
  const { error } = await supabase.from("usage_event").insert({
    user_id: userId,
    kind,
    provider: usage?.provider ?? providerId,
    model: usage?.model ?? model,
    input_tokens: usage?.inputTokens ?? 0,
    output_tokens: usage?.outputTokens ?? 0,
    est_cost: costForUsage(usage),
  });
  if (error) console.error("Failed to log AI usage:", error.message);
}

async function storeInterviewSource(
  supabase: AppClient,
  userId: string,
  draft: string,
  output: InterviewRewriteResponse,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("source")
    .insert({
      user_id: userId,
      kind: "interview",
      raw_input: draft,
      ai_output: output as unknown as Json,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("Failed to store interview source:", error?.message);
    return null;
  }
  return data.id;
}

function readQuestion(formData: FormData) {
  return {
    category: formData.get("category") ?? "",
    textJa: formData.get("textJa"),
    textZh: formData.get("textZh") ?? "",
    keywords: formData.get("keywords") ?? "",
  };
}
