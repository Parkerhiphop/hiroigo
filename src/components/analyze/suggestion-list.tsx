"use client";

import { useActionState, useContext, useState } from "react";

import { SavedCardStatus } from "@/components/analyze/saved-card-status";
import { SourceBadge } from "@/components/source-badge";
import { RateControl, SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { LookupPatchContext } from "@/lib/lookup/use-lookup-index";
import { saveSuggestedCards } from "@/lib/ai/actions";
import type { SuggestionView } from "@/lib/ai/view";

export function SuggestionList({
  view,
  rate,
  marked = false,
}: {
  view: { sourceId: string; suggestions: SuggestionView[] };
  rate?: number;
  marked?: boolean;
}) {
  const [ownRate, setOwnRate] = useState(1);
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium text-primary">建議卡片</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">按「＋」存那一張</p>
      </div>
      {rate === undefined ? <RateControl value={ownRate} onChange={setOwnRate} /> : null}
      <ul className="flex flex-col gap-3">
        {view.suggestions.map((suggestion) => (
          <SuggestionRow
            key={suggestion.index}
            sourceId={view.sourceId}
            suggestion={suggestion}
            rate={rate ?? ownRate}
            marked={marked}
          />
        ))}
      </ul>
    </section>
  );
}

function SuggestionRow({
  sourceId,
  suggestion,
  rate,
  marked = false,
}: {
  sourceId: string;
  suggestion: SuggestionView;
  rate: number;
  marked?: boolean;
}) {
  const patch = useContext(LookupPatchContext);
  const [state, saveAction, pending] = useActionState(
    async (previous: import("@/lib/ai/view").SaveActionState, form: FormData) => {
      const result = await saveSuggestedCards(previous, form);
      if (result?.status === "saved" || result?.status === "duplicate")
        patch(result.patch);
      return result;
    },
    null,
  );
  const cardId =
    state?.status === "saved" || state?.status === "duplicate"
      ? state.cardId
      : suggestion.cardId;
  return (
    <li className="rounded-2xl border px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-medium text-primary">
            <span>{suggestion.typeLabel}</span>
            {marked && !cardId ? <SourceBadge source="ai" /> : null}
          </p>
          <p lang="ja" className="mt-1 text-lg leading-snug break-words">
            {suggestion.headline}
          </p>
          {suggestion.reading ? (
            <p lang="ja" className="text-sm text-muted-foreground">
              {suggestion.reading}
            </p>
          ) : null}
          <p className="mt-1 text-sm leading-6">{suggestion.meaningZh}</p>
          {suggestion.notes ? (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {suggestion.notes}
            </p>
          ) : null}
        </div>
        <SpeakButton text={suggestion.spoken} rate={rate} />
        {cardId ? (
          <SavedCardStatus
            state={state?.status === "saved" ? "added" : "existing"}
            cardId={cardId}
          />
        ) : (
          <form action={saveAction}>
            <input type="hidden" name="sourceId" value={sourceId} />
            <input type="hidden" name="index" value={suggestion.index} />
            <Button
              type="submit"
              variant="outline"
              className="h-11 min-w-11 shrink-0 px-2"
              aria-label={`收藏：${suggestion.headline}`}
              disabled={pending}
            >
              {pending ? "儲存中…" : <span className="text-xl">＋</span>}
            </Button>
          </form>
        )}
      </div>
      {state?.status === "error" ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </li>
  );
}
