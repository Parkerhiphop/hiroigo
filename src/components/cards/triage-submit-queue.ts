"use client";

import { createTriageEntries, type TriageOperation } from "@/lib/review/inline-triage";
import {
  createSubmitQueue,
  type SendResult,
  type SubmitQueue,
} from "@/lib/review/submit-queue";

export const triageEntries = createTriageEntries();

let queue: SubmitQueue<TriageOperation> | undefined;

export function triageSubmitQueue(): SubmitQueue<TriageOperation> {
  if (queue) return queue;
  const created = createSubmitQueue<TriageOperation>({
    async send(operation) {
      const response = await fetch("/api/cards/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(operation),
        redirect: "error",
      });
      if (!response.ok) return { ok: false, message: "沒有送出，請再按一次" };
      const result: SendResult = await response.json();
      if (result.ok) triageEntries.settle(operation, null);
      return result;
    },
    onPermanentFailure: triageEntries.settle,
  });
  if (typeof window !== "undefined") {
    let warning = false;
    created.subscribe(() => {
      const unsent = !created.getSnapshot().idle;
      if (unsent === warning) return;
      warning = unsent;
      if (warning) window.addEventListener("beforeunload", warnBeforeUnload);
      else window.removeEventListener("beforeunload", warnBeforeUnload);
    });
    window.addEventListener("online", () => {
      if (!created.getSnapshot().idle) created.retry();
    });
  }
  queue = created;
  return created;
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}
