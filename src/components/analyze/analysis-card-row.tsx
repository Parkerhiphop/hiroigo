"use client";

import { useActionState, useContext, type ReactNode } from "react";

import { InputCardTags, useInputTagRow } from "@/components/analyze/input-card-tags";
import { SavedCardStatus } from "@/components/analyze/saved-card-status";
import { SourceBadge } from "@/components/source-badge";
import { SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { saveSuggestedCards } from "@/lib/ai/actions";
import type { SaveActionState } from "@/lib/ai/view";
import type { CardType } from "@/lib/cards/types";
import { LookupPatchContext } from "@/lib/lookup/use-lookup-index";

export function AnalysisCardRow({
  sourceId,
  kind,
  index,
  cardId: initialCardId,
  title,
  spoken,
  rate,
  marked,
  children,
}: {
  sourceId: string;
  kind: CardType;
  index: number;
  cardId: string | null;
  title: string;
  spoken: string;
  rate: number;
  marked?: boolean;
  children: ReactNode;
}) {
  const patch = useContext(LookupPatchContext);
  const tagRow = useInputTagRow();
  const [state, saveAction, pending] = useActionState(
    async (previous: SaveActionState, form: FormData) => {
      const result = await saveSuggestedCards(previous, form);
      if (result?.status === "saved" || result?.status === "duplicate") {
        patch(result.patch);
        tagRow.saved(result.cardId, result.status === "duplicate", result.tags);
      }
      return result;
    },
    null,
  );
  const cardId =
    state?.status === "saved" || state?.status === "duplicate"
      ? state.cardId
      : initialCardId;
  return (
    <li className="rounded-2xl border px-3 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 wrap-anywhere">
          {marked && !cardId ? (
            <div className="flex justify-end">
              <SourceBadge source="ai" />
            </div>
          ) : null}
          {children}
        </div>
        <SpeakButton text={spoken} rate={rate} />
        {cardId ? (
          <SavedCardStatus
            state={state?.status === "saved" ? "added" : "existing"}
            cardId={cardId}
            collected
          />
        ) : (
          <form action={saveAction} className="shrink-0">
            <input type="hidden" name="sourceId" value={sourceId} />
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="index" value={index} />
            <Button
              type="submit"
              variant="outline"
              className="h-11 min-w-11 px-2"
              aria-label={`收藏：${title}`}
              disabled={pending}
            >
              {pending ? "儲存中…" : <span className="text-xl">＋</span>}
            </Button>
          </form>
        )}
      </div>
      {cardId && <InputCardTags row={tagRow.row} cardId={cardId} title={title} />}
      {state?.status === "error" ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </li>
  );
}
