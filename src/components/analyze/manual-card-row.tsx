"use client";

import Link from "next/link";
import { useActionState, useContext, useEffect, useId, useRef, useState } from "react";

import { InputCardTags, useInputTagRow } from "@/components/analyze/input-card-tags";
import { ManualCardFields } from "@/components/analyze/manual-card-fields";
import { Button } from "@/components/ui/button";
import { LookupPatchContext } from "@/lib/lookup/use-lookup-index";
import { cardHrefFromHome } from "@/lib/cards/back-link";
import { guessReading, isKanaOnly } from "@/lib/cards/reading-guess";
import { saveManualCard } from "@/lib/dictionary/actions";
import { normalizeJapaneseInput } from "@/lib/kanji/japanese";
import { loadTokenizer } from "@/lib/tokenize/load";

/** D6: neither the user's cards nor JMdict match, so the user types the card. */
export function ManualCardRow({
  word,
  disabled,
  onRequestAi,
}: {
  word: string;
  disabled: boolean;
  onRequestAi: () => void;
}) {
  const [open, setOpen] = useState(false);
  const patch = useContext(LookupPatchContext);
  const tagRow = useInputTagRow(open);
  const [state, save, pending] = useActionState(
    async (
      previous: import("@/lib/dictionary/actions").DictionaryCardState,
      form: FormData,
    ) => {
      const result = await saveManualCard(previous, form);
      if (result?.status === "added" || result?.status === "duplicate") {
        patch(result.patch);
        tagRow.saved(result.cardId, result.status === "duplicate");
      }
      return result;
    },
    null,
  );
  const aiUsageHintId = useId();
  const writing = normalizeJapaneseInput(word.trim());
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

  const saved = state?.status === "added" || state?.status === "duplicate";
  const title = saved ? (state.patch?.cards?.[0]?.lemma ?? writing) : writing;

  if (!open && !saved) {
    return (
      <div className="px-3 py-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => setOpen(true)}
          >
            手動建卡
          </Button>
          <Button
            type="button"
            disabled={disabled}
            onClick={onRequestAi}
            aria-describedby={aiUsageHintId}
          >
            用 AI 解析
          </Button>
        </div>
        <p
          id={aiUsageHintId}
          className="mt-1.5 text-right text-xs whitespace-nowrap text-muted-foreground"
        >
          會呼叫 AI，計入用量
        </p>
      </div>
    );
  }

  return (
    <>
      {saved ? (
        <div className="border-b px-3 py-2">
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium" lang="ja">
                {title}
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
          <InputCardTags row={tagRow.row} cardId={state.cardId} title={title} />
        </div>
      ) : (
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
      )}
      <Button
        type="button"
        variant="ghost"
        className="w-full justify-start rounded-none px-3 text-muted-foreground"
        disabled={disabled}
        onClick={onRequestAi}
      >
        改用 AI 解析
      </Button>
    </>
  );
}
