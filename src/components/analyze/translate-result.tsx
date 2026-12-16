"use client";

import { useEffect, useRef, useState } from "react";

import { SuggestionList } from "@/components/analyze/suggestion-list";
import { RateControl, SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import type { TranslateView } from "@/lib/ai/view";

export function TranslateLoading() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 rounded-2xl border p-4">
      <div className="h-4 w-1/2 rounded-md bg-muted motion-safe:animate-pulse" />
      <div className="h-4 w-2/3 rounded-md bg-muted motion-safe:animate-pulse" />
      <div className="h-4 w-3/4 rounded-md bg-muted motion-safe:animate-pulse" />
    </div>
  );
}

export function TranslateResult({ view }: { view: TranslateView }) {
  const [rate, setRate] = useState(1);
  const ambiguous = view.interpretations.length > 1;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-label="翻譯結果" className="flex min-w-0 flex-col gap-4">
        {view.noteZh ? (
          <div className="rounded-xl border bg-muted px-4 py-3">
            <h2 className="text-sm font-medium">先說明</h2>
            <p className="mt-1 text-sm leading-6">{view.noteZh}</p>
          </div>
        ) : null}
        {ambiguous ? <p className="text-sm">這句有不只一種意思，分開翻給你看</p> : null}
        <RateControl value={rate} onChange={setRate} />
        {view.interpretations.map(({ meaningZh, best, variants }, index) => {
          const heading = ambiguous ? `如果你是指：${meaningZh}` : undefined;
          return (
            <section
              key={index}
              aria-label={heading}
              className="min-w-0 rounded-2xl border p-4"
            >
              {heading ? <h2 className="mb-1 font-medium">{heading}</h2> : null}
              <div className="divide-y">
                <TranslationLine {...best} explanation={best.whyZh} rate={rate} best />
                {variants.map((line) => (
                  <TranslationLine
                    key={line.register}
                    {...line}
                    explanation={line.noteZh}
                    rate={rate}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </section>
      {view.suggestions.length ? <SuggestionList view={view} rate={rate} /> : null}
    </div>
  );
}

function TranslationLine({
  ja,
  register,
  explanation,
  rate,
  best = false,
}: {
  ja: string;
  register: string;
  explanation: string;
  rate: number;
  best?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap gap-2">
        {best ? (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
            最自然
          </span>
        ) : null}
        <span lang="ja" className="rounded-full border px-2 py-0.5 text-xs">
          {register}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
        <p
          lang="ja"
          className={`min-w-0 flex-1 basis-32 wrap-anywhere ${best ? "text-xl font-medium" : "text-base"}`}
        >
          {ja}
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <SpeakButton text={ja} rate={rate} />
          <CopyButton text={ja} />
        </div>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{explanation}</p>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 min-w-16"
      aria-live="polite"
      onClick={() => void copy()}
    >
      {copied ? "已複製" : "複製"}
    </Button>
  );
}
