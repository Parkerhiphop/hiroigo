"use client";

import { useActionState, useState } from "react";

import { RewritePanel } from "@/components/interview/rewrite-panel";
import { ScriptPlayback } from "@/components/interview/script-playback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteQuestion,
  restoreAnswerVersion,
  saveAnswerVersion,
  updateQuestion,
} from "@/lib/interview/actions";
import {
  CREATED_BY_LABEL,
  type InterviewQuestionView,
  type InterviewVersionView,
} from "@/lib/interview/types";
import { formatAppDateTime } from "@/lib/time";

export function QuestionCard({
  question,
  open,
  onToggle,
  rate,
  voiceURI,
}: {
  question: InterviewQuestionView;
  open: boolean;
  onToggle: () => void;
  rate: number;
  voiceURI: string;
}) {
  const [lang, setLang] = useState<"ja" | "en">("ja");
  const versions = question.versions.filter((version) => version.lang === lang);
  const current = versions.find((version) => version.isCurrent) ?? null;
  const older = versions.filter((version) => !version.isCurrent);
  const playbackLang = lang === "ja" ? "ja-JP" : "en-US";

  return (
    <article className="rounded-2xl border bg-card">
      <button
        type="button"
        className="w-full px-4 py-4 text-left text-lg leading-8"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span lang="ja">{question.textJa}</span>
      </button>
      {open ? (
        <div className="flex flex-col gap-4 px-4 pb-4">
          <p className="text-xs text-muted-foreground">{question.category}</p>
          {question.textZh ? (
            <p className="text-sm leading-6">{question.textZh}</p>
          ) : null}
          {question.keywords ? (
            <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
              {question.keywords}
            </p>
          ) : null}
          <ScriptPlayback
            text={question.textJa}
            lang="ja-JP"
            rate={rate}
            voiceURI={voiceURI}
            label="題目"
          />
          <div role="tablist" aria-label="話稿語言" className="flex gap-2">
            <TabButton selected={lang === "ja"} onClick={() => setLang("ja")}>
              日文
            </TabButton>
            <TabButton selected={lang === "en"} onClick={() => setLang("en")}>
              英文
            </TabButton>
          </div>
          <div role="tabpanel">
            {current ? (
              <section aria-label={lang === "ja" ? "現行日文話稿" : "現行英文話稿"}>
                <p lang={lang} className="whitespace-pre-wrap text-base leading-8">
                  {current.script}
                </p>
                {current.keywords && current.keywords !== question.keywords ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                    這版關鍵字
                    {"\n"}
                    {current.keywords}
                  </p>
                ) : null}
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">
                {lang === "ja" ? "還沒有日文話稿。" : "還沒有英文話稿。"}
              </p>
            )}
            {current ? (
              <div className="mt-3">
                <ScriptPlayback
                  text={current.script}
                  lang={playbackLang}
                  rate={rate}
                  voiceURI={lang === "ja" ? voiceURI : undefined}
                  label="話稿"
                />
              </div>
            ) : null}
            {older.length > 0 ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm">先前版本</summary>
                <ul className="mt-2 flex flex-col gap-3">
                  {older.map((version) => (
                    <li key={version.id} className="rounded-xl border px-3 py-3">
                      <VersionMeta version={version} />
                      <p
                        lang={version.lang}
                        className="mt-2 whitespace-pre-wrap text-sm leading-7"
                      >
                        {version.script}
                      </p>
                      <RestoreForm id={version.id} />
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
          <AnswerForm key={lang} questionId={question.id} lang={lang} current={current} />
          {lang === "ja" ? <RewritePanel questionId={question.id} /> : null}
          <QuestionEditor question={question} />
          <DeleteQuestion id={question.id} />
        </div>
      ) : null}
    </article>
  );
}

function TabButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      type="button"
      role="tab"
      aria-selected={selected}
      variant={selected ? "default" : "outline"}
      className="h-11"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function VersionMeta({ version }: { version: InterviewVersionView }) {
  return (
    <p className="text-xs text-muted-foreground">
      {CREATED_BY_LABEL[version.createdBy]} · {formatAppDateTime(version.createdAt)}
      {version.note ? ` · ${version.note}` : ""}
    </p>
  );
}

function RestoreForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(restoreAnswerVersion, null);
  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" className="h-11" disabled={pending}>
        還原
      </Button>
      {state?.status === "error" ? (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function AnswerForm({
  questionId,
  lang,
  current,
}: {
  questionId: string;
  lang: "ja" | "en";
  current: InterviewVersionView | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(saveAnswerVersion, null);
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        編輯話稿
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="questionId" value={questionId} />
      <input type="hidden" name="lang" value={lang} />
      <Label htmlFor={`answer-${questionId}-${lang}`}>話稿</Label>
      <Textarea
        id={`answer-${questionId}-${lang}`}
        name="script"
        lang={lang}
        rows={6}
        required
        maxLength={8000}
        defaultValue={current?.script ?? ""}
      />
      <Label htmlFor={`answer-keywords-${questionId}-${lang}`}>這版關鍵字</Label>
      <Textarea
        id={`answer-keywords-${questionId}-${lang}`}
        name="keywords"
        rows={3}
        maxLength={4000}
        defaultValue={current?.keywords ?? ""}
      />
      <Label htmlFor={`answer-note-${questionId}-${lang}`}>備註</Label>
      <Input
        id={`answer-note-${questionId}-${lang}`}
        name="note"
        maxLength={500}
        className="h-11"
        defaultValue=""
      />
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "儲存中…" : "存成新版本"}
      </Button>
      {state ? (
        <p
          className={state.status === "error" ? "text-sm text-destructive" : "text-sm"}
          role="status"
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function QuestionEditor({ question }: { question: InterviewQuestionView }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(updateQuestion, null);
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        編輯題目
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={question.id} />
      <Label htmlFor={`category-${question.id}`}>分類（選填）</Label>
      <Input
        id={`category-${question.id}`}
        name="category"
        maxLength={80}
        placeholder="留白時歸入未分類"
        className="h-11"
        defaultValue={question.category}
      />
      <Label htmlFor={`ja-${question.id}`}>日文題目</Label>
      <Textarea
        id={`ja-${question.id}`}
        name="textJa"
        lang="ja"
        required
        rows={2}
        maxLength={2000}
        defaultValue={question.textJa}
      />
      <Label htmlFor={`zh-${question.id}`}>中文</Label>
      <Textarea
        id={`zh-${question.id}`}
        name="textZh"
        rows={2}
        maxLength={2000}
        defaultValue={question.textZh}
      />
      <Label htmlFor={`keywords-${question.id}`}>關鍵字</Label>
      <Textarea
        id={`keywords-${question.id}`}
        name="keywords"
        rows={3}
        maxLength={4000}
        defaultValue={question.keywords}
      />
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "儲存中…" : "儲存題目"}
      </Button>
      {state ? (
        <p
          className={state.status === "error" ? "text-sm text-destructive" : "text-sm"}
          role="status"
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function DeleteQuestion({ id }: { id: string }) {
  const [armed, setArmed] = useState(false);
  const [state, action, pending] = useActionState(deleteQuestion, null);
  if (!armed) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => setArmed(true)}
      >
        刪除題目
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" className="h-11" disabled={pending}>
        確定刪除
      </Button>
      {state?.status === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
