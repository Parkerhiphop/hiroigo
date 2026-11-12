"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { audioCharCount } from "@/lib/tts/normalize";
import type { TtsPlan } from "@/lib/tts/plan";

export function BulkGenerate({ sentences }: { sentences: string[] }) {
  const [plan, setPlan] = useState<TtsPlan | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "planning" | "confirm" | "running" | "done" | "error"
  >("idle");
  const [done, setDone] = useState(0);
  const [message, setMessage] = useState("");

  const previewChars = sentences.reduce(
    (sum, sentence) => sum + audioCharCount(sentence),
    0,
  );

  async function ask() {
    setPhase("planning");
    setMessage("");
    try {
      const response = await fetch("/api/tts/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ texts: sentences }),
        cache: "no-store",
      });
      if (!response.ok) {
        setPhase("error");
        setMessage("無法計算這次要產生的字數。");
        return;
      }
      const body = (await response.json()) as TtsPlan;
      setPlan(body);
      setPhase("confirm");
    } catch {
      setPhase("error");
      setMessage("無法計算這次要產生的字數。");
    }
  }

  async function start() {
    if (!plan) return;
    const indexes = plan.pendingIndexes;
    setPhase("running");
    setDone(0);
    for (let index = 0; index < indexes.length; index += 1) {
      const sentence = sentences[indexes[index] ?? -1];
      if (!sentence) continue;
      setDone(index);
      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: sentence, regenerate: false }),
          cache: "no-store",
        });
        if (!response.ok) {
          setPhase("error");
          setMessage(`第 ${index + 1} 句產生失敗，已停下來。`);
          return;
        }
      } catch {
        setPhase("error");
        setMessage(`第 ${index + 1} 句產生失敗，已停下來。`);
        return;
      }
    }
    setDone(indexes.length);
    setPhase("done");
  }

  const overCap =
    plan != null && plan.usageKnown && plan.pendingChars > plan.remainingChars;

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={sentences.length === 0 || phase === "planning" || phase === "running"}
        onClick={() => void ask()}
      >
        全部生成 AI 語音
      </Button>
      <p className="text-xs text-muted-foreground">
        這段大約 {previewChars.toLocaleString("zh-Hant")}{" "}
        字。按下後會先顯示實際要送出的字數。
      </p>
      {phase === "confirm" && plan ? (
        <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm leading-6">
          <p>
            這段共 {plan.sentences} 句、{plan.totalChars.toLocaleString("zh-Hant")}{" "}
            字。其中 {plan.pendingSentences} 句（
            {plan.pendingChars.toLocaleString("zh-Hant")} 字）還沒有 AI 語音。今日已用{" "}
            {plan.usedChars.toLocaleString("zh-Hant")} /{" "}
            {plan.cap.toLocaleString("zh-Hant")} 字。
          </p>
          {!plan.canGenerate ? (
            <p className="mt-2">現在無法產生新的 AI 語音。已經存下來的句子仍可播放。</p>
          ) : null}
          {overCap ? (
            <p className="mt-2">
              這次的 {plan.pendingChars.toLocaleString("zh-Hant")} 字超過今日剩餘的{" "}
              {plan.remainingChars.toLocaleString("zh-Hant")} 字。
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {plan.canGenerate && plan.pendingSentences > 0 && !overCap ? (
              <Button type="button" className="h-11" onClick={() => void start()}>
                開始生成
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                setPlan(null);
                setPhase("idle");
              }}
            >
              {plan.pendingSentences === 0 ? "關閉" : "取消"}
            </Button>
          </div>
        </div>
      ) : null}
      {phase === "running" && plan ? (
        <p role="status">
          生成中 {done} / {plan.pendingSentences}
        </p>
      ) : null}
      {phase === "done" && plan ? (
        <p role="status">已生成 {plan.pendingSentences} 句。之後播放不會再產生一次。</p>
      ) : null}
      {phase === "error" ? (
        <p role="alert" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
