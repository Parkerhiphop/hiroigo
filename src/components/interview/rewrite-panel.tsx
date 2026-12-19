"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fillAiVersion, rewriteInterview } from "@/lib/interview/actions";
import { preferredRecorderMime } from "@/lib/interview/audio-mime";
import type { RewriteState } from "@/lib/interview/types";

const MAX_RECORD_MS = 3 * 60 * 1000;

export function RewritePanel({ questionId }: { questionId: string }) {
  const [draft, setDraft] = useState("");
  const [targetSeconds, setTargetSeconds] = useState(60);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [state, action, pending] = useActionState(rewriteInterview, null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      recorder.current?.stop();
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  async function toggleRecording() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setVoiceError(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError("這個瀏覽器不能錄音，請改用打字。");
      return;
    }
    const mime = preferredRecorderMime((type) => MediaRecorder.isTypeSupported(type));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const next = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunks.current = [];
      next.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      next.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        if (timer.current !== null) window.clearTimeout(timer.current);
        const blob = new Blob(chunks.current, {
          type: next.mimeType || mime || "audio/webm",
        });
        void sendAudio(blob);
      };
      recorder.current = next;
      next.start();
      setRecording(true);
      timer.current = window.setTimeout(() => next.stop(), MAX_RECORD_MS);
    } catch {
      setVoiceError("沒有麥克風權限，或這台裝置不能錄音。");
    }
  }

  async function sendAudio(blob: Blob) {
    setTranscribing(true);
    setVoiceError(null);
    try {
      const body = new FormData();
      body.set("audio", blob, "draft.webm");
      const response = await fetch("/api/interview/transcribe", {
        method: "POST",
        body,
      });
      const payload = (await response.json()) as { transcript?: string; error?: string };
      if (!response.ok || !payload.transcript) {
        setVoiceError(payload.error ?? "沒有聽出內容。請再錄一次。");
        return;
      }
      setDraft((current) =>
        current.trim()
          ? `${current.trim()}\n${payload.transcript}`
          : (payload.transcript ?? ""),
      );
    } catch {
      setVoiceError("錄音沒有送出。請再試一次。");
    } finally {
      setTranscribing(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-dashed p-3">
      <h3 className="text-sm font-medium">AI 話稿修正</h3>
      <p className="text-sm leading-6 text-muted-foreground">
        用中文或日文寫草稿，也可以錄音。產生之後可以改，按「填入」才會存成新版本。
      </p>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="questionId" value={questionId} />
        <label className="flex flex-col gap-2 text-sm font-medium">
          目標秒數
          <input
            name="targetSeconds"
            type="number"
            min={10}
            max={180}
            inputMode="numeric"
            value={targetSeconds}
            aria-label="目標秒數"
            className="h-11 w-28 rounded-lg border border-input bg-transparent px-2.5 text-base"
            onChange={(event) => setTargetSeconds(Number(event.target.value))}
          />
        </label>
        <Label htmlFor={`draft-${questionId}`}>草稿</Label>
        <Textarea
          id={`draft-${questionId}`}
          name="draft"
          rows={5}
          value={draft}
          maxLength={8000}
          placeholder="例如：我想做能自己改產品的全端工程師。"
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={transcribing}
            onClick={() => void toggleRecording()}
          >
            {recording ? "停止錄音" : transcribing ? "轉錄中…" : "錄音"}
          </Button>
          <Button
            type="submit"
            className="h-11"
            disabled={pending || draft.trim().length === 0}
          >
            {pending ? "產生中…" : "產生話稿"}
          </Button>
        </div>
      </form>
      {voiceError ? (
        <p className="text-sm text-destructive" role="alert">
          {voiceError}
        </p>
      ) : null}
      {state?.status === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}
      {state?.status === "ok" ? (
        <RewriteEditor key={state.sourceId} questionId={questionId} state={state} />
      ) : null}
    </section>
  );
}

function RewriteEditor({
  questionId,
  state,
}: {
  questionId: string;
  state: Extract<RewriteState, { status: "ok" }>;
}) {
  const [script, setScript] = useState(state.scriptJa);
  const [keywords, setKeywords] = useState(state.keywords);
  const [fillState, fillAction, pending] = useActionState(fillAiVersion, null);

  return (
    <form action={fillAction} className="flex flex-col gap-3">
      <input type="hidden" name="questionId" value={questionId} />
      <input type="hidden" name="sourceId" value={state.sourceId} />
      <input type="hidden" name="targetSeconds" value={state.targetSeconds} />
      <p className="text-sm text-muted-foreground">
        目標 {state.targetSeconds} 秒 · 預估朗讀 {state.estimatedSeconds} 秒
      </p>
      {state.faithfulJa ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">直譯</p>
          <p lang="ja" className="whitespace-pre-wrap text-sm leading-7">
            {state.faithfulJa}
          </p>
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">原稿</p>
          <pre className="min-h-28 whitespace-pre-wrap rounded-lg border bg-muted/40 px-3 py-2 text-sm leading-7">
            {state.draft}
          </pre>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`script-${state.sourceId}`}>面試話稿</Label>
          <Textarea
            id={`script-${state.sourceId}`}
            name="script"
            lang="ja"
            rows={6}
            value={script}
            maxLength={8000}
            onChange={(event) => setScript(event.target.value)}
          />
        </div>
      </div>
      <Label htmlFor={`keywords-${state.sourceId}`}>關鍵字</Label>
      <Textarea
        id={`keywords-${state.sourceId}`}
        name="keywords"
        rows={3}
        value={keywords}
        maxLength={4000}
        onChange={(event) => setKeywords(event.target.value)}
      />
      {state.changes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {state.changes.map((change) => (
            <li key={change.summaryZh} className="text-sm leading-6">
              <span className="font-medium">{change.summaryZh}</span>
              <span className="text-muted-foreground"> {change.reasonZh}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        type="submit"
        className="h-11"
        disabled={pending || script.trim().length === 0}
      >
        {pending ? "填入中…" : "填入"}
      </Button>
      {fillState?.status === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {fillState.message}
        </p>
      ) : null}
      {fillState?.status === "ok" ? (
        <p className="text-sm" role="status">
          {fillState.message}
        </p>
      ) : null}
    </form>
  );
}
