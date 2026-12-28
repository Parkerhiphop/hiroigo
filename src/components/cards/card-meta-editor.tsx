"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { TagSheet } from "@/components/cards/tag-sheet";
import { Button } from "@/components/ui/button";
import { applyCardTags, setCardLevel } from "@/lib/cards/tag-actions";
import { JLPT_LEVELS, type JlptLevel } from "@/lib/cards/tags";

/** JLPT level and user tags on the card detail page. */
export function CardMetaEditor({
  cardId,
  level,
  tags,
}: {
  cardId: string;
  level: JlptLevel | null;
  tags: string[];
}) {
  const router = useRouter();
  const levelId = useId();
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function changeLevel(raw: string) {
    setError(null);
    startTransition(async () => {
      const result = await setCardLevel(cardId, raw ? Number(raw) : null);
      if (!result.ok) setError(result.message);
      router.refresh();
    });
  }

  function remove(tag: string) {
    setError(null);
    startTransition(async () => {
      const result = await applyCardTags({ cardIds: [cardId], remove: [tag] });
      if (!result.ok) setError(result.message);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="card-meta" className="flex flex-col gap-3">
      <h2 id="card-meta" className="font-medium">
        N 級與標籤
      </h2>
      <div className="flex items-center gap-2 text-sm">
        <label htmlFor={levelId}>N 級</label>
        <select
          id={levelId}
          value={level ? String(level) : ""}
          disabled={pending}
          onChange={(event) => changeLevel(event.target.value)}
          className="h-9 rounded-lg border bg-background px-2 text-sm"
        >
          <option value="">不設定</option>
          {JLPT_LEVELS.map((value) => (
            <option key={value} value={String(value)}>
              N{value}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">僅供參考</span>
      </div>
      <ul className="flex flex-wrap items-center gap-2" aria-label="標籤">
        {tags.map((tag) => (
          <li
            key={tag}
            className="flex items-center gap-1 rounded-full border border-dashed py-0.5 pr-1 pl-3 text-sm"
          >
            {tag}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={`移除標籤：${tag}`}
              disabled={pending}
              onClick={() => remove(tag)}
            >
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
        <li>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11"
            onClick={() => setSheet(true)}
          >
            加標籤
          </Button>
        </li>
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {sheet && (
        <TagSheet
          title="幫這張卡加標籤"
          onClose={() => setSheet(false)}
          onApply={async (change) => {
            const result = await applyCardTags({ cardIds: [cardId], ...change });
            if (result.ok) {
              setSheet(false);
              router.refresh();
            }
            return result;
          }}
        />
      )}
    </section>
  );
}
