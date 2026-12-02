"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { QuestionCard } from "@/components/interview/question-card";
import { TtsEngineNotice } from "@/components/tts/engine-notice";
import {
  JapaneseVoiceNotice,
  JapaneseVoiceSelect,
  RateControl,
} from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createQuestion } from "@/lib/interview/actions";
import type { InterviewQuestionView } from "@/lib/interview/types";

export function InterviewBank({
  questions,
  error,
  initialOpenId,
}: {
  questions: InterviewQuestionView[];
  error: string | null;
  initialOpenId: string | null;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState(initialOpenId);
  const [category, setCategory] = useState("全部");
  const [query, setQuery] = useState("");
  const [rate, setRate] = useState(1);
  const [voiceURI, setVoiceURI] = useState("");
  const [adding, setAdding] = useState(false);

  const categories = useMemo(() => {
    const names = new Set(questions.map((question) => question.category));
    return ["全部", ...names];
  }, [questions]);

  const visible = questions.filter((question) => {
    if (category !== "全部" && question.category !== category) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    const haystack = [
      question.category,
      question.textJa,
      question.textZh,
      question.keywords,
      ...question.versions.flatMap((version) => [
        version.script,
        version.keywords,
        version.note,
      ]),
    ]
      .join("\n")
      .toLowerCase();
    return haystack.includes(needle);
  });

  function toggle(id: string) {
    const next = openId === id ? null : id;
    setOpenId(next);
    router.replace(next ? `/shukatsu?open=${next}` : "/shukatsu", { scroll: false });
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl tracking-tight">就活</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {questions.length === 0 ? "還沒有題目" : `${questions.length} 題`}
          </p>
        </div>
        <Link
          href="/shukatsu/import"
          className="inline-flex h-11 items-center rounded-lg border border-border px-3 text-sm font-medium"
        >
          匯入題庫
        </Link>
      </header>

      <div className="flex flex-col gap-3">
        <Label htmlFor="shukatsu-search">搜尋</Label>
        <Input
          id="shukatsu-search"
          value={query}
          className="h-11"
          placeholder="題目、話稿、關鍵字"
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex flex-wrap gap-2" aria-label="分類">
          {categories.map((name) => (
            <Button
              key={name}
              type="button"
              variant={name === category ? "default" : "outline"}
              className="h-11"
              aria-pressed={name === category}
              onClick={() => setCategory(name)}
            >
              {name}
            </Button>
          ))}
        </div>
        <RateControl value={rate} onChange={setRate} />
        <JapaneseVoiceSelect value={voiceURI} onChange={setVoiceURI} />
        <JapaneseVoiceNotice />
        <TtsEngineNotice />
      </div>

      {error ? (
        <p
          className="rounded-xl border border-destructive/30 px-4 py-3 text-sm"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {adding ? (
        <NewQuestionForm onDone={() => setAdding(false)} />
      ) : (
        <Button type="button" className="h-11" onClick={() => setAdding(true)}>
          新增題目
        </Button>
      )}

      {visible.length === 0 && !error ? (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          沒有符合的題目。可以新增，或從 Markdown 匯入。
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((question) => (
            <li key={question.id}>
              <QuestionCard
                question={question}
                open={openId === question.id}
                onToggle={() => toggle(question.id)}
                rate={rate}
                voiceURI={voiceURI}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewQuestionForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(createQuestion, null);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-2xl border p-3">
      <Label htmlFor="new-category">分類（選填）</Label>
      <Input
        id="new-category"
        name="category"
        maxLength={80}
        className="h-11"
        placeholder="留白時歸入未分類"
      />
      <Label htmlFor="new-ja">日文題目</Label>
      <Textarea id="new-ja" name="textJa" required rows={2} maxLength={2000} />
      <Label htmlFor="new-zh">中文</Label>
      <Textarea id="new-zh" name="textZh" rows={2} maxLength={2000} />
      <Label htmlFor="new-keywords">關鍵字</Label>
      <Textarea id="new-keywords" name="keywords" rows={3} maxLength={4000} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "儲存中…" : "儲存題目"}
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>
          取消
        </Button>
      </div>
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
