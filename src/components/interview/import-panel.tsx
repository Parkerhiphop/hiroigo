"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { commitInterviewImport } from "@/lib/interview/actions";
import { parseInterviewFiles, type ParsedBank } from "@/lib/interview/parse-markdown";

type LoadedFile = { name: string; text: string };

export function ImportPanel() {
  const router = useRouter();
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [preview, setPreview] = useState<ParsedBank | null>(null);
  const [dragging, setDragging] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [state, action, pending] = useActionState(commitInterviewImport, null);

  useEffect(() => {
    if (state?.status === "ok") router.push("/shukatsu");
  }, [state, router]);

  async function load(list: FileList | File[]) {
    const chosen = [...list].filter((file) => /\.(md|markdown)$/i.test(file.name));
    if (chosen.length === 0) {
      setReadError("請放入 .md 檔。");
      return;
    }
    setReadError(null);
    const loaded = await Promise.all(
      chosen.map(async (file) => ({ name: file.name, text: await file.text() })),
    );
    setFiles(loaded);
    setPreview(parseInterviewFiles(loaded));
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <header>
        <p className="text-sm text-muted-foreground">
          <Link href="/shukatsu" className="underline underline-offset-4">
            返回就活
          </Link>
        </p>
        <h1 className="mt-2 font-display text-4xl tracking-tight">匯入就活題庫</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          把 Obsidian 的 Markdown
          拖進來。先看每個分類有幾題、哪些題還沒有日文話稿，再決定要不要寫進題庫。同一題再匯一次不會複製。
        </p>
      </header>

      <label
        className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center ${
          dragging ? "border-primary bg-accent" : "border-border"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void load(event.dataTransfer.files);
        }}
      >
        <span className="text-sm">把 .md 檔拖到這裡，或點一下選擇</span>
        <input
          aria-label="Markdown 檔案"
          type="file"
          accept=".md,.markdown,text/markdown"
          multiple
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) void load(event.target.files);
          }}
        />
      </label>

      {readError ? (
        <p className="text-sm text-destructive" role="alert">
          {readError}
        </p>
      ) : null}

      {preview ? (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {preview.categories.map((row) => (
              <li key={row.category} className="rounded-xl border px-3 py-3 text-sm">
                {row.category} {row.count} 題
              </li>
            ))}
          </ul>
          <section aria-label="沒有日文話稿" className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">沒有日文話稿</h2>
            {preview.missingJapanese.length === 0 ? (
              <p className="text-sm text-muted-foreground">每一題都有日文話稿。</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {preview.missingJapanese.map((question) => (
                  <li
                    key={`${question.category}-${question.textJa}`}
                    className="text-sm leading-6"
                  >
                    {question.category} · <span lang="ja">{question.textJa}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {preview.emptyFiles.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              這些檔案沒有題目：{preview.emptyFiles.join("、")}
            </p>
          ) : null}
          <form action={action}>
            <input type="hidden" name="files" value={JSON.stringify(files)} />
            <Button
              type="submit"
              className="h-11"
              disabled={pending || preview.questions.length === 0}
            >
              {pending ? "匯入中…" : `匯入 ${preview.questions.length} 題`}
            </Button>
          </form>
        </div>
      ) : null}

      {state?.status === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
