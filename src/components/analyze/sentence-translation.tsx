"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { shouldAutoTranslateSentence } from "@/lib/analyze/sentence";
import { translateSentence } from "@/lib/translate/actions";
import type { TranslateSentenceResult } from "@/lib/translate/request";

const tabs = ["Google", "AI"] as const;

export function SentenceTranslation({
  text,
  visible,
  translationZh,
  aiPending,
  aiDisabled,
  formId,
  onFullAnalysis,
}: {
  text: string;
  visible: boolean;
  translationZh: string;
  aiPending: boolean;
  aiDisabled: boolean;
  formId: string;
  onFullAnalysis: () => void;
}) {
  const id = useId();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Google");
  const auto = shouldAutoTranslateSentence(text);
  const requested = useRef(false);
  const [result, dispatch, pending] = useActionState<
    TranslateSentenceResult | null,
    string
  >(async (_, input) => {
    try {
      return await translateSentence(input);
    } catch {
      return { status: "error", message: "翻譯失敗。" };
    }
  }, null);
  useEffect(() => {
    if (!visible || !auto || requested.current) return;
    requested.current = true;
    startTransition(() => dispatch(text));
  }, [visible, auto, text, dispatch]);

  function requestTranslation() {
    requested.current = true;
    startTransition(() => dispatch(text));
  }

  if (!visible) return null;
  return (
    <section
      className="flex min-w-0 flex-col gap-2 rounded-xl border px-4 py-3"
      aria-labelledby={`${id}-heading`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-heading`} className="text-sm font-medium text-primary">
          翻譯
        </h2>
        <div role="tablist" aria-label="翻譯來源" className="flex gap-1">
          {tabs.map((name) => (
            <Button
              key={name}
              type="button"
              role="tab"
              id={`${id}-${name}`}
              aria-controls={`${id}-panel-${name}`}
              aria-selected={tab === name}
              tabIndex={tab === name ? 0 : -1}
              className="h-11 min-w-16"
              variant={tab === name ? "default" : "outline"}
              onClick={() => setTab(name)}
              onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
                  return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? "Google"
                    : event.key === "End"
                      ? "AI"
                      : name === "Google"
                        ? "AI"
                        : "Google";
                setTab(next);
                document.getElementById(`${id}-${next}`)?.focus();
              }}
            >
              {name}
            </Button>
          ))}
        </div>
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel-Google`}
        aria-labelledby={`${id}-Google`}
        hidden={tab !== "Google"}
        className="min-w-0 text-sm leading-6 wrap-anywhere"
      >
        {pending || (auto && !result) ? (
          <p role="status" className="text-muted-foreground">
            翻譯中…
          </p>
        ) : result?.status === "ok" ? (
          <p>{result.translationZh}</p>
        ) : result?.status === "error" ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-destructive">翻譯失敗。</p>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={requestTranslation}
            >
              重試
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={requestTranslation}
          >
            翻譯這段
          </Button>
        )}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel-AI`}
        aria-labelledby={`${id}-AI`}
        hidden={tab !== "AI"}
        className="min-w-0 text-sm leading-6 wrap-anywhere"
      >
        {aiPending ? (
          <p role="status" className="text-muted-foreground">
            AI 解析中…
          </p>
        ) : translationZh.trim() ? (
          <p>{translationZh}</p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted-foreground">AI 翻譯會跟整句解析一起做。</p>
            <Button
              type="submit"
              form={formId}
              variant="outline"
              className="h-11"
              disabled={aiDisabled}
              onClick={onFullAnalysis}
            >
              用 AI 翻譯
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
