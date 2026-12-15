"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { ManualCardFields } from "@/components/analyze/manual-card-fields";
import { cardHrefFromHome } from "@/lib/cards/back-link";
import { guessReading, isKanaOnly } from "@/lib/cards/reading-guess";
import { saveManualCard } from "@/lib/dictionary/actions";
import { loadTokenizer } from "@/lib/tokenize/load";

/** D6: neither the user's cards nor JMdict match, so the user types the card. */
export function ManualCardRow({ word, disabled }: { word: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, save, pending] = useActionState(saveManualCard, null);
  const writing = word.trim();
  const [reading, setReading] = useState(() => guessReading(writing, null));
  const touched = useRef(false);

  useEffect(() => {
    if (!open || isKanaOnly(writing)) return;
    let ignore = false;
    const text = writing.normalize("NFKC");
    loadTokenizer(window.location.search)
      .then((tokenizer) => tokenizer.tokenize(text))
      .then((tokens) => {
        if (ignore || touched.current) return;
        setReading((current) => current || guessReading(text, tokens));
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [open, writing]);

  if (state?.status === "added" || state?.status === "duplicate") {
    return (
      <div className="flex items-center gap-2.5 border-b px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium" lang="ja">
            {writing}
          </p>
          <p className="text-sm text-muted-foreground">手動建立</p>
        </div>
        <div
          role="status"
          className="flex shrink-0 flex-wrap gap-x-1.5 text-sm text-primary"
        >
          <span>{state.status === "added" ? "✓ 已加入" : "已經有這張卡"}</span>
          <Link
            className="underline underline-offset-4"
            href={cardHrefFromHome(state.cardId)}
          >
            {state.status === "added" ? "查看卡片" : "查看"}
          </Link>
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        className="w-full border-t px-3 py-3 text-left text-sm font-medium"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        手動建卡（不用 AI）
      </button>
    );
  }

  return (
    <form action={save} className="border-b" aria-label="手動建卡">
      <ManualCardFields
        heading="手動建卡（不用 AI）"
        writing={writing}
        reading={reading}
        onReadingChange={(value) => {
          touched.current = true;
          setReading(value);
        }}
        fieldErrors={state?.status === "invalid" ? state.fieldErrors : undefined}
        pending={pending}
        onCancel={() => setOpen(false)}
      />
      {state?.status === "error" ? (
        <p role="alert" className="px-3 pb-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
