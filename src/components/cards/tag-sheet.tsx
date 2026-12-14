"use client";

import { useEffect, useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listTagOptions } from "@/lib/cards/tag-actions";
import { normalizeTag, tagError } from "@/lib/cards/tags";

type ApplyResult = { ok: true; count: number } | { ok: false; message: string };

/**
 * Pick or type one tag, then add it to (or remove it from) the cards the
 * caller chose. Recently used tags come first, so the tag you are working on
 * is one tap away.
 */
export function TagSheet({
  title,
  onApply,
  onClose,
}: {
  title: string;
  onApply: (change: { add: string[]; remove: string[] }) => Promise<ApplyResult>;
  onClose: () => void;
}) {
  const inputId = useId();
  const [value, setValue] = useState("");
  const [options, setOptions] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    void listTagOptions().then((result) => {
      if (live) setOptions(result.ok ? result.tags.map(({ tag }) => tag) : []);
    });
    return () => {
      live = false;
    };
  }, []);

  const tag = normalizeTag(value);

  function submit(kind: "add" | "remove") {
    const problem = tagError(value);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await onApply(
        kind === "add" ? { add: [tag], remove: [] } : { add: [], remove: [tag] },
      );
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-2xl border-2 border-foreground bg-background p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          關閉
        </Button>
      </div>
      <label htmlFor={inputId} className="sr-only">
        標籤
      </label>
      <Input
        id={inputId}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
        placeholder="輸入新標籤，或點下面的"
        className="h-11"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit("add");
          }
        }}
      />
      {options === null ? (
        <p className="text-sm text-muted-foreground">正在讀取標籤…</p>
      ) : options.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">最近用過</p>
          <div className="flex flex-wrap gap-2">
            {options.slice(0, 12).map((option) => (
              <Button
                key={option}
                type="button"
                size="sm"
                variant={option === tag ? "default" : "outline"}
                aria-pressed={option === tag}
                className="min-h-9 rounded-full"
                onClick={() => {
                  setValue(option);
                  setError(null);
                }}
              >
                {option}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending || !tag} onClick={() => submit("add")}>
          {pending ? "套用中…" : "加上"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending || !tag}
          onClick={() => submit("remove")}
        >
          移除這個標籤
        </Button>
      </div>
    </section>
  );
}
