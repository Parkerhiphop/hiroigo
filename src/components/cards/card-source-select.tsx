"use client";

import { useId } from "react";

import { Label } from "@/components/ui/label";
import type { CardSource } from "@/lib/cards/library";

export function CardSourceSelect({
  sources,
  value,
}: {
  sources: CardSource[];
  value: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 text-sm">
      <Label htmlFor={id}>來源</Label>
      <select
        id={id}
        name="source"
        defaultValue={value}
        className="h-9 max-w-40 rounded-lg border bg-background px-2 text-sm"
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        <option value="">全部</option>
        {sources.map((source) => (
          <option key={source.value} value={source.value}>
            {source.label}
          </option>
        ))}
      </select>
    </div>
  );
}
