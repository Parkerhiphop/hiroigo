"use client";

import { useTtsStatus } from "@/components/tts/tts-provider";
import { engineMessage } from "@/lib/tts/engine-message";

export function TtsEngineNotice() {
  const status = useTtsStatus();
  const message = engineMessage(status);
  if (!message || !status) return null;
  return (
    <p
      role="status"
      data-tts-engine={status.engine}
      className="rounded-xl border border-border bg-card px-4 py-3 text-sm leading-6"
    >
      {message}
    </p>
  );
}
