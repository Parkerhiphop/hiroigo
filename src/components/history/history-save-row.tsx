"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { guessReading } from "@/lib/cards/reading-guess";
import { loadTokenizer } from "@/lib/tokenize/load";
import { ManualCardFields } from "@/components/analyze/manual-card-fields";
import { Button } from "@/components/ui/button";
import type { HistoryLookup } from "@/lib/lookup/history";
import type { HistorySaveResult } from "@/lib/lookup/save-history-actions";

export type SaveState = HistorySaveResult | { status: "saving" };

export function isSaved(state: SaveState | undefined) {
  return state?.status === "added" || state?.status === "duplicate";
}

export function HistorySaveButton({
  row,
  state,
  disabled,
  onSave,
}: {
  row: HistoryLookup;
  state?: SaveState;
  disabled: boolean;
  onSave: () => void;
}) {
  if (state?.status === "added" || state?.status === "duplicate") {
    return (
      <div
        role="status"
        className="flex shrink-0 flex-wrap gap-x-1.5 text-sm text-primary"
      >
        <span>{state.status === "added" ? "✓ 已收藏" : "已經有這張卡"}</span>
        <Link href={`/cards/${state.cardId}`} className="underline underline-offset-4">
          查看
        </Link>
      </div>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 min-w-11 shrink-0 px-2"
      disabled={disabled || state?.status === "saving"}
      aria-label={state?.status === "saving" ? undefined : `收藏：${row.text}`}
      onClick={onSave}
    >
      {state?.status === "saving" ? "儲存中…" : <span className="text-xl">＋</span>}
    </Button>
  );
}

export function HistorySaveDetails({
  state,
  disabled,
  onSave,
  onManual,
  onCancel,
}: {
  state?: SaveState;
  disabled: boolean;
  onSave: (entryId: string) => void;
  onManual: (form: FormData, entryId?: string) => Promise<HistorySaveResult>;
  onCancel: () => void;
}) {
  if (state?.status === "candidates")
    return (
      <div className="grid gap-2 border-t bg-muted/50 px-3 py-3 text-sm">
        <p>有 {state.entries.length} 個意思，選一個：</p>
        {state.entries.map((entry) => (
          <div key={entry.id} className="flex items-center gap-2">
            <p className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-medium" lang="ja">
                {entry.writing}
              </span>{" "}
              <span className="text-muted-foreground">
                <span lang="ja">{entry.reading}</span>・
                <span lang="en">{entry.gloss}</span>
              </span>
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => onSave(entry.id)}
            >
              選這個
            </Button>
          </div>
        ))}
      </div>
    );
  if (state?.status === "manual")
    return (
      <ManualHistoryForm
        key={state.entryId ?? state.writing}
        state={state}
        disabled={disabled}
        onSave={onManual}
        onCancel={onCancel}
      />
    );
  if (state?.status === "error")
    return (
      <p role="alert" className="border-t px-3 py-2 text-sm text-destructive">
        {state.message}
      </p>
    );
  return null;
}

function ManualHistoryForm({
  state,
  disabled,
  onSave,
  onCancel,
}: {
  state: Extract<SaveState, { status: "manual" }>;
  disabled: boolean;
  onSave: (form: FormData, entryId?: string) => Promise<HistorySaveResult>;
  onCancel: () => void;
}) {
  const [reading, setReading] = useState(state.reading);
  const touched = useRef(false);
  useEffect(() => {
    if (state.reading) return;
    let ignore = false;
    const text = state.writing.normalize("NFKC");
    loadTokenizer(window.location.search)
      .then((tokenizer) => tokenizer.tokenize(text))
      .then((tokens) => {
        if (!ignore && !touched.current)
          setReading((current) => current || guessReading(text, tokens));
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [state.reading, state.writing]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<HistorySaveResult | null>(null);
  return (
    <form
      aria-label="手動建卡"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || disabled) return;
        const form = new FormData(event.currentTarget);
        setPending(true);
        try {
          setResult(await onSave(form, state.entryId));
        } finally {
          setPending(false);
        }
      }}
    >
      <ManualCardFields
        heading="手動建卡"
        writing={state.writing}
        reading={reading}
        onReadingChange={(value) => {
          touched.current = true;
          setReading(value);
        }}
        pending={pending || disabled}
        fieldErrors={result?.status === "invalid" ? result.fieldErrors : undefined}
        onCancel={onCancel}
      />
      {result?.status === "error" && (
        <p role="alert" className="px-3 pb-2 text-sm text-destructive">
          {result.message}
        </p>
      )}
    </form>
  );
}
