"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { updateAutoplayAudio } from "@/lib/settings/actions";

const LABEL = "卡片出現時自動發音";

/**
 * Optimistic: the switch flips at once and rolls back with a message if the
 * server did not save it. `onChange` lets the review screen follow the value.
 */
export function AutoplayToggle({
  enabled,
  onChange,
  variant,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  variant: "switch" | "icon";
}) {
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle() {
    const next = !enabled;
    onChange(next);
    setError(null);
    startTransition(async () => {
      let saved: Awaited<ReturnType<typeof updateAutoplayAudio>> | undefined;
      try {
        saved = await updateAutoplayAudio(next);
      } catch {
        saved = undefined;
      }
      if (!saved?.ok) {
        onChange(!next);
        setError(saved?.message ?? "沒有存到，請再試一次");
      }
    });
  }

  const message = error ? (
    <p className="text-sm text-destructive" role="alert">
      {error}
    </p>
  ) : null;

  if (variant === "icon") {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          aria-label={LABEL}
          aria-pressed={enabled}
          title={enabled ? "自動發音：開" : "自動發音：關"}
          onClick={toggle}
        >
          {enabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        </Button>
        {message}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="flex flex-col">
          <span>{LABEL}</span>
          <span className="text-sm text-muted-foreground">
            複習時正面一出現就念，翻面念背面；例句要自己按。所有裝置共用。
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="size-5 shrink-0 accent-primary"
          checked={enabled}
          onChange={toggle}
        />
      </label>
      {message}
    </div>
  );
}

export function AutoplaySetting({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  return <AutoplayToggle enabled={enabled} onChange={setEnabled} variant="switch" />;
}
