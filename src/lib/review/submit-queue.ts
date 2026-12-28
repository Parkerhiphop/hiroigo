/**
 * Sends review ratings in the background, one at a time and in order, so the
 * review screen can show the next card without waiting for the server.
 * Each item keeps its client-generated id, so a resend is idempotent.
 */

export type SendResult = { ok: true } | { ok: false; message: string; permanent?: true };

export type QueueSnapshot = {
  /** Ratings not yet confirmed by the server. */
  pending: number;
  /** Pending ratings older than the slow threshold. */
  slow: number;
  /** Pending ratings while the first one has exhausted its quick retries. */
  failed: number;
  idle: boolean;
};

export type SubmitQueue<T> = {
  enqueue(item: T): void;
  /** Send the first pending rating now and clear the failure state. */
  retry(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): QueueSnapshot;
};

const QUICK_RETRY_MS = [1000, 3000, 9000] as const;
const SLOW_RETRY_MS = 30_000;
const SLOW_AFTER_MS = 3000;

export function createSubmitQueue<T>(options: {
  send: (item: T) => Promise<SendResult>;
  onPermanentFailure?: (item: T, message: string) => void;
}): SubmitQueue<T> {
  const items: { item: T; enqueuedAt: number }[] = [];
  const listeners = new Set<() => void>();
  let inFlight = false;
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let snapshot: QueueSnapshot = { pending: 0, slow: 0, failed: 0, idle: true };

  function emit() {
    const now = Date.now();
    const slow = items.filter((entry) => now - entry.enqueuedAt >= SLOW_AFTER_MS).length;
    const failed = failures > QUICK_RETRY_MS.length ? items.length : 0;
    const next = { pending: items.length, slow, failed, idle: items.length === 0 };
    if (
      next.pending !== snapshot.pending ||
      next.slow !== snapshot.slow ||
      next.failed !== snapshot.failed
    ) {
      snapshot = next;
      for (const listener of listeners) listener();
    }
    scheduleSlowCheck(now);
  }

  // Re-emit when the next pending rating crosses the slow threshold.
  function scheduleSlowCheck(now: number) {
    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = null;
    const waiting = items.find((entry) => now - entry.enqueuedAt < SLOW_AFTER_MS);
    if (!waiting) return;
    slowTimer = setTimeout(emit, waiting.enqueuedAt + SLOW_AFTER_MS - now);
  }

  async function pump() {
    if (inFlight || retryTimer || items.length === 0) return;
    inFlight = true;
    let result: SendResult;
    try {
      result = await options.send(items[0].item);
    } catch {
      result = { ok: false, message: "network" };
    }
    inFlight = false;
    if (result.ok || result.permanent) {
      const entry = items.shift()!;
      if (!result.ok) options.onPermanentFailure?.(entry.item, result.message);
      failures = 0;
      emit();
      void pump();
      return;
    }
    failures += 1;
    const delay = QUICK_RETRY_MS[failures - 1] ?? SLOW_RETRY_MS;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void pump();
    }, delay);
    emit();
  }

  return {
    enqueue(item) {
      items.push({ item, enqueuedAt: Date.now() });
      emit();
      void pump();
    },
    retry() {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      failures = 0;
      emit();
      void pump();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
  };
}
