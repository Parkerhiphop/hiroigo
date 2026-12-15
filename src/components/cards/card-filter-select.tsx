"use client";

import { useId } from "react";

import { Label } from "@/components/ui/label";

/** Submits the surrounding search form as soon as the choice changes. */
export function CardFilterSelect({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 text-sm">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        name={name}
        defaultValue={value}
        className="h-9 max-w-40 rounded-lg border bg-background px-2 text-sm"
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        <option value="">全部</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
