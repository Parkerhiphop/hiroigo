"use client";

import Link from "next/link";
import { useActionState, useContext, useState } from "react";

import { ManualCardFields } from "@/components/analyze/manual-card-fields";
import { TagSheet } from "@/components/cards/tag-sheet";
import { Button } from "@/components/ui/button";
import { LookupPatchContext } from "@/lib/lookup/use-lookup-index";
import { cardHrefFromHome } from "@/lib/cards/back-link";
import { applyCardTags } from "@/lib/cards/tag-actions";
import { saveDictionaryCard } from "@/lib/dictionary/actions";
import type { DictionaryMatch } from "@/lib/dictionary/lookup";

const POS_LABELS: Record<string, string> = {
  n: "名詞",
  "n-adv": "副詞性名詞",
  "n-pr": "專有名詞",
  "n-pref": "名詞前綴",
  "n-suf": "名詞後綴",
  "n-t": "時間名詞",
  vs: "する動詞",
  "vs-i": "する動詞",
  "vs-s": "する動詞",
  "vs-c": "する動詞",
  v1: "一段動詞",
  "v1-s": "一段動詞",
  v5aru: "五段動詞",
  vz: "ずる動詞",
  vk: "來る動詞",
  vi: "自動詞",
  vt: "他動詞",
  "adj-i": "い形容詞",
  "adj-ix": "い形容詞",
  "adj-na": "な形容詞",
  "adj-no": "の形容詞",
  "adj-pn": "連體詞",
  "adj-t": "タル形容詞",
  "adj-f": "連體詞",
  "adj-ku": "ク活用形容詞",
  "adj-shiku": "シク活用形容詞",
  "adj-nari": "ナリ活用形容詞",
  adv: "副詞",
  "adv-to": "副詞",
  aux: "助詞／助動詞",
  "aux-v": "助動詞",
  "aux-adj": "助形容詞",
  conj: "接續詞",
  cop: "判斷詞",
  ctr: "量詞",
  exp: "慣用表達",
  int: "感嘆詞",
  num: "數詞",
  pn: "代名詞",
  pref: "前綴",
  prt: "助詞",
  suf: "後綴",
  unc: "詞性未分類",
  "v-unspec": "動詞",
};

function partOfSpeech(tags: string[]) {
  return [
    ...new Set(
      tags.map(
        (tag) =>
          POS_LABELS[tag] ??
          (/^v[245]/.test(tag)
            ? (
                { v2: "二段動詞", v4: "四段動詞", v5: "五段動詞" } as Record<
                  string,
                  string
                >
              )[tag.slice(0, 2)]
            : tag),
      ),
    ),
  ].join("・");
}

export function DictionaryRow({
  entry,
  query,
  preferredReading,
}: {
  entry: DictionaryMatch;
  query: string;
  preferredReading?: string;
}) {
  const patch = useContext(LookupPatchContext);
  const [state, save, pending] = useActionState(
    async (
      previous: import("@/lib/dictionary/actions").DictionaryCardState,
      form: FormData,
    ) => {
      const result = await saveDictionaryCard(
        entry.id,
        preferredReading ? { writing: query, reading: preferredReading } : query,
        previous,
        form,
      );
      if (result?.status === "added" || result?.status === "duplicate")
        patch(result.patch);
      return result;
    },
    null,
  );
  const [editing, setEditing] = useState(false);
  const [reading, setReading] = useState(entry.reading);
  const [tagging, setTagging] = useState(false);
  const [tagged, setTagged] = useState<string | null>(null);
  const saved = state?.status === "added" || state?.status === "duplicate";
  const manual = !saved && (editing || state?.status === "manual");

  return (
    <>
      <form
        action={save}
        onSubmit={() => {
          if (manual) setEditing(true);
        }}
        className="border-b last:border-b-0"
      >
        <div className="flex items-center gap-2.5 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">
              <span lang="ja">{entry.writing}</span>
              <span
                lang="ja"
                className="ml-1.5 text-sm font-normal text-muted-foreground"
              >
                {entry.reading}
              </span>
              {entry.common ? (
                <span className="ml-1.5 rounded border px-1 text-xs font-normal text-muted-foreground">
                  常用
                </span>
              ) : null}
            </p>
            <p className="truncate text-sm text-muted-foreground" title={entry.gloss}>
              {entry.pos.length ? <>{partOfSpeech(entry.pos)}・</> : null}
              <span lang="en">{entry.gloss}</span>
            </p>
          </div>
          {saved ? (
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
              {tagged ? (
                <span>已加上「{tagged}」</span>
              ) : (
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => setTagging(true)}
                >
                  加標籤
                </button>
              )}
            </div>
          ) : !manual ? (
            <Button
              type="submit"
              variant="outline"
              className="h-11 min-w-11 shrink-0 px-2"
              aria-label={pending ? undefined : `加入卡片：${entry.writing}`}
              disabled={pending}
            >
              {pending ? "建立中…" : <span className="text-xl">＋</span>}
            </Button>
          ) : null}
        </div>
        {manual ? (
          <>
            <input type="hidden" name="manual" value="1" />
            <ManualCardFields
              heading="AI 沒有回應，請自己填中文意思"
              writing={entry.writing}
              reading={reading}
              onReadingChange={setReading}
              meaningPlaceholder={entry.gloss}
              fieldErrors={state?.status === "invalid" ? state.fieldErrors : undefined}
              pending={pending}
            />
          </>
        ) : null}
        {state?.status === "error" ? (
          <p role="alert" className="px-3 pb-2 text-sm text-destructive">
            {state.message}
          </p>
        ) : null}
      </form>
      {tagging && saved ? (
        <div className="border-b p-2">
          <TagSheet
            title={`幫「${entry.writing}」加標籤`}
            onClose={() => setTagging(false)}
            onApply={async (change) => {
              const result = await applyCardTags({ cardIds: [state.cardId], ...change });
              if (result.ok) {
                setTagging(false);
                setTagged(change.add[0] ?? null);
              }
              return result;
            }}
          />
        </div>
      ) : null}
    </>
  );
}
