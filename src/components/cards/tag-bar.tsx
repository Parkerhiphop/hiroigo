"use client";

import { useEffect, useRef, useState } from "react";

import { useTags } from "@/components/cards/tag-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  tagChips,
  tagInputMatches,
  tagToggle,
  type TagChange,
  type TagTarget,
} from "@/lib/cards/tag-bar";
import { isSystemTag, tagError } from "@/lib/cards/tags";
import { isImeKey } from "@/lib/lookup/keys-guard";

export function TagBar({
  cards,
  limit,
  onApplied,
  onConfirmAdd,
}: {
  cards: readonly TagTarget[];
  limit?: number;
  onApplied?: (change: TagChange, sequence: number) => void;
  onConfirmAdd?: (tag: string) => void;
}) {
  const { options, recentLoaded, requestOptions, withTags, mutate } = useTags();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const targets = onConfirmAdd ? [] : cards.map(withTags);
  const chips = tagChips(targets, options, limit, order ?? undefined);

  useEffect(() => {
    void requestOptions();
  }, [requestOptions]);

  if (order === null && recentLoaded && chips.length > 0) {
    setOrder(chips.map(({ tag }) => tag));
  }

  const matches = tagInputMatches(value, [
    ...new Set([...targets.flatMap(({ tags }) => tags), ...options]),
  ]);

  async function choose(tag: string, addOnly: boolean, fromInput = false) {
    const problem = tagError(tag) ?? (isSystemTag(tag) ? "這個標籤由系統使用。" : null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setValue("");
    if (fromInput) input.current?.focus();
    if (onConfirmAdd) {
      onConfirmAdd(tag);
      return;
    }
    const change = tagToggle(targets, tag, addOnly);
    if (!change.ids.length) return;
    setOrder(chips.map(({ tag }) => tag));
    const result = await mutate(change, cards);
    if (result.ok) {
      if (result.change.ids.length) onApplied?.(result.change, result.sequence);
    } else {
      setError(result.message);
    }
  }

  return (
    <section aria-label="標籤" className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {chips.map(({ tag, pressed, count }) => (
          <Button
            key={tag}
            type="button"
            size="sm"
            variant={pressed === true ? "default" : "outline"}
            className="h-auto min-h-11 min-w-11 max-w-full rounded-full whitespace-normal wrap-anywhere"
            aria-pressed={pressed}
            aria-label={pressed === true ? `移除標籤：${tag}` : undefined}
            onClick={() => void choose(tag, false)}
          >
            {pressed === true
              ? `✓ ${tag}`
              : pressed === "mixed"
                ? `${tag} ${count}/${targets.length}`
                : tag}
          </Button>
        ))}
        <Input
          ref={input}
          aria-label="其他標籤"
          placeholder="其他標籤…"
          autoComplete="off"
          className="h-11 w-auto min-w-0 flex-[1_1_8rem] text-base"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (!isImeKey(event) && matches.tag) void choose(matches.tag, true, true);
          }}
        />
      </div>
      {matches.tag && (matches.matches.length > 0 || matches.canCreate) ? (
        <div className="divide-y rounded-xl border">
          {matches.matches.map((tag) => (
            <Button
              key={tag}
              type="button"
              variant="ghost"
              className="h-auto min-h-11 w-full justify-start whitespace-normal wrap-anywhere"
              onClick={() => void choose(tag, true, true)}
            >
              {tag}
            </Button>
          ))}
          {matches.canCreate && (
            <Button
              type="button"
              variant="ghost"
              className="h-auto min-h-11 w-full justify-start whitespace-normal wrap-anywhere"
              onClick={() => void choose(matches.tag, true, true)}
            >
              新增「{matches.tag}」
            </Button>
          )}
        </div>
      ) : null}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
