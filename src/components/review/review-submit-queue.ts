"use client";

import { useSyncExternalStore } from "react";

import { submitReview } from "@/lib/review/actions";
import type { ReviewSubmission } from "@/lib/review/schema";
import {
  createSubmitQueue,
  type QueueSnapshot,
  type SubmitQueue,
} from "@/lib/review/submit-queue";

const IDLE: QueueSnapshot = { pending: 0, slow: 0, failed: 0, idle: true };

let queue: SubmitQueue<ReviewSubmission> | null = null;

/**
 * One queue per page load. It lives at module scope so ratings keep sending
 * while the user moves to another tab inside the app.
 */
export function reviewSubmitQueue(): SubmitQueue<ReviewSubmission> {
  if (queue) return queue;
  const created = createSubmitQueue<ReviewSubmission>({
    send: async (submission) => {
      const result = await submitReview(submission);
      return result.ok ? { ok: true } : { ok: false, message: result.message };
    },
  });
  if (typeof window !== "undefined") {
    let warning = false;
    created.subscribe(() => {
      const unsent = !created.getSnapshot().idle;
      if (unsent && !warning) window.addEventListener("beforeunload", warnBeforeUnload);
      if (!unsent && warning)
        window.removeEventListener("beforeunload", warnBeforeUnload);
      warning = unsent;
    });
    window.addEventListener("online", () => {
      if (created.getSnapshot().failed > 0) created.retry();
    });
  }
  queue = created;
  return created;
}

export function useReviewSubmitQueue(): [SubmitQueue<ReviewSubmission>, QueueSnapshot] {
  const current = reviewSubmitQueue();
  const snapshot = useSyncExternalStore(
    current.subscribe,
    current.getSnapshot,
    () => IDLE,
  );
  return [current, snapshot];
}

/** Tests only: start the next test with an empty queue. */
export function resetReviewSubmitQueue() {
  if (typeof window !== "undefined") {
    window.removeEventListener("beforeunload", warnBeforeUnload);
  }
  queue = null;
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers show the prompt only when returnValue is set.
  event.returnValue = "";
}
