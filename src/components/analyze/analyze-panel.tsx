"use client";

import { useActionState, useState } from "react";

import { RateControl, SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { analyzeInput, saveSuggestedCards } from "@/lib/ai/actions";
import type { AnalyzeView, SaveActionState, SuggestionView } from "@/lib/ai/view";

export function AnalyzePanel() {
  const [input, setInput] = useState("");
  const [state, action, pending] = useActionState(analyzeInput, null);
  const view = state?.status === "ok" ? state.view : null;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8">
      <header>
        <h1 className="font-display text-4xl tracking-tight">解析</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          貼上單字、句子或一段話，中文或英文夾在裡面也行。說明用繁體中文。建議卡片要勾了才會存，不會自動收藏。
        </p>
      </header>

      <form action={action} className="flex flex-col gap-3">
        <Label htmlFor="analyze-input">日文</Label>
        <Textarea
          id="analyze-input"
          name="input"
          required
          rows={8}
          value={input}
          maxLength={8000}
          disabled={pending}
          placeholder="例如：今さら断るわけにもいかない。"
          onChange={(event) => setInput(event.target.value)}
        />
        <Button
          type="submit"
          className="h-11"
          disabled={pending || input.trim().length === 0}
        >
          {pending ? "解析中…" : "解析"}
        </Button>
      </form>

      {state?.status === "error" ? (
        <p className="text-sm leading-6 text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}

      {view ? <AnalyzeResult key={view.sourceId} view={view} /> : null}
    </div>
  );
}

function AnalyzeResult({ view }: { view: AnalyzeView }) {
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-primary">總結</h2>
        <p className="text-sm leading-6">{view.summaryZh}</p>
      </section>

      {view.words.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">用字</h2>
          <ul className="flex flex-col gap-3">
            {view.words.map((word) => (
              <li
                key={`${word.surface}-${word.reading}`}
                className="rounded-2xl border px-4 py-3"
              >
                <p className="text-lg">
                  {word.surface}
                  <span className="ml-2 text-sm text-muted-foreground">
                    {word.reading}
                  </span>
                </p>
                <p className="mt-1 text-sm leading-6">
                  {word.partOfSpeech}・{word.meaningZh}
                </p>
                {word.baseForm !== word.surface || word.inflection ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    基本形 {word.baseForm}
                    {word.inflection ? `・${word.inflection}` : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.grammarPoints.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">文法</h2>
          <ul className="flex flex-col gap-3">
            {view.grammarPoints.map((point) => (
              <li
                key={`${point.surface}-${point.pattern}`}
                className="rounded-2xl border px-4 py-3"
              >
                <p className="text-lg">{point.pattern}</p>
                {point.surface !== point.pattern ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    文中是「{point.surface}」
                  </p>
                ) : null}
                <p className="mt-1 text-sm leading-6">{point.meaningZh}</p>
                {point.noteZh ? (
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {point.noteZh}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.corrections.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">訂正</h2>
          <ul className="flex flex-col gap-3">
            {view.corrections.map((correction) => (
              <li
                key={`${correction.original}-${correction.corrected}`}
                className="rounded-2xl border px-4 py-3 text-sm leading-6"
              >
                <p>
                  <span className="text-muted-foreground">原文 </span>
                  {correction.original}
                </p>
                <p>
                  <span className="text-muted-foreground">改成 </span>
                  {correction.corrected}
                </p>
                <p className="mt-1 text-muted-foreground">{correction.reasonZh}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.register ? (
        <section className="rounded-2xl border px-4 py-3">
          <h2 className="text-sm font-medium text-primary">語體</h2>
          <p className="mt-1 text-sm leading-6">
            {view.register.label}
            {view.register.noteZh ? `・${view.register.noteZh}` : ""}
          </p>
        </section>
      ) : null}

      <SuggestionList view={view} />
    </div>
  );
}

function SuggestionList({ view }: { view: AnalyzeView }) {
  const [rate, setRate] = useState(1);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [saveState, saveAction, pending] = useActionState(saveSuggestedCards, null);
  const [seenSave, setSeenSave] = useState<SaveActionState>(null);
  if (saveState !== seenSave) {
    setSeenSave(saveState);
    if (saveState?.status === "saved") setChecked(new Set());
  }

  const saved = new Set(
    view.suggestions.filter((item) => item.saved).map((item) => item.index),
  );
  if (saveState?.status === "saved") {
    for (const index of saveState.handledIndexes) saved.add(index);
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium text-primary">建議卡片</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          勾選要留下的卡片。已收藏的預設不勾，也不會再存一次。
        </p>
      </div>
      <RateControl value={rate} onChange={setRate} />
      <form action={saveAction} className="flex flex-col gap-3">
        <input type="hidden" name="sourceId" value={view.sourceId} />
        <ul className="flex flex-col gap-3">
          {view.suggestions.map((suggestion) => (
            <SuggestionRow
              key={suggestion.index}
              suggestion={suggestion}
              rate={rate}
              saved={saved.has(suggestion.index)}
              checked={checked.has(suggestion.index)}
              onCheckedChange={(next) => {
                setChecked((current) => {
                  const copy = new Set(current);
                  if (next) copy.add(suggestion.index);
                  else copy.delete(suggestion.index);
                  return copy;
                });
              }}
            />
          ))}
        </ul>
        {saveState?.status === "error" ? (
          <p className="text-sm leading-6 text-destructive" role="alert">
            {saveState.message}
          </p>
        ) : null}
        {saveState?.status === "saved" ? (
          <p className="text-sm leading-6" role="status">
            {saveState.saved > 0
              ? `已儲存 ${saveState.saved} 張。`
              : "這些卡片都已經收藏了。"}
          </p>
        ) : null}
        <Button type="submit" className="h-11" disabled={pending || checked.size === 0}>
          {pending ? "儲存中…" : "儲存勾選的卡片"}
        </Button>
      </form>
    </section>
  );
}

function SuggestionRow({
  suggestion,
  rate,
  saved,
  checked,
  onCheckedChange,
}: {
  suggestion: SuggestionView;
  rate: number;
  saved: boolean;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const label = saved ? `已收藏：${suggestion.headline}` : `收藏：${suggestion.headline}`;
  return (
    <li className="rounded-2xl border px-4 py-3">
      <div className="flex items-start gap-3">
        <label className="mt-1 flex items-center">
          <input
            type="checkbox"
            className="size-4"
            name={saved ? undefined : "index"}
            value={suggestion.index}
            checked={saved ? false : checked}
            disabled={saved}
            aria-label={label}
            onChange={(event) => onCheckedChange(event.target.checked)}
          />
        </label>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-primary">
            {suggestion.typeLabel}
            {saved ? "・已收藏" : ""}
          </p>
          <p className="mt-1 text-lg leading-snug break-words">{suggestion.headline}</p>
          {suggestion.reading ? (
            <p className="text-sm text-muted-foreground">{suggestion.reading}</p>
          ) : null}
          <p className="mt-1 text-sm leading-6">{suggestion.meaningZh}</p>
          {suggestion.notes ? (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {suggestion.notes}
            </p>
          ) : null}
        </div>
        <SpeakButton text={suggestion.spoken} rate={rate} />
      </div>
    </li>
  );
}
