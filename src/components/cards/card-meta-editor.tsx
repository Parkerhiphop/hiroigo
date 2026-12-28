"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { TagBar } from "@/components/cards/tag-bar";
import { TagProvider } from "@/components/cards/tag-provider";
import { setCardLevel } from "@/lib/cards/tag-actions";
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
          className="h-11 rounded-lg border bg-background px-2 text-sm"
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
      <TagProvider>
        <TagBar cards={[{ id: cardId, tags }]} />
      </TagProvider>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
