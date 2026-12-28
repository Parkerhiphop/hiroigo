import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createSubmitQueue, type SendResult } from "@/lib/review/submit-queue";

type Item = { id: string };

function deferred() {
  let resolve!: (value: SendResult) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<SendResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T00:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createSubmitQueue", () => {
  test("sends in order with one request in flight", async () => {
    const calls: string[] = [];
    const pending: ReturnType<typeof deferred>[] = [];
    const queue = createSubmitQueue<Item>({
      send: (item) => {
        calls.push(item.id);
        const next = deferred();
        pending.push(next);
        return next.promise;
      },
    });
    queue.enqueue({ id: "a" });
    queue.enqueue({ id: "b" });
    expect(calls).toEqual(["a"]);
    expect(queue.getSnapshot()).toMatchObject({ pending: 2, idle: false });

    pending[0].resolve({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(["a", "b"]);
    expect(queue.getSnapshot().pending).toBe(1);

    pending[1].resolve({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.getSnapshot()).toEqual({ pending: 0, slow: 0, failed: 0, idle: true });
  });

  test("retries the same item after 1, 3 and 9 seconds, then reports it as failed", async () => {
    const send = vi.fn<(item: Item) => Promise<SendResult>>(async () => {
      throw new Error("offline");
    });
    const queue = createSubmitQueue<Item>({ send });
    queue.enqueue({ id: "a" });
    queue.enqueue({ id: "b" });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(send).toHaveBeenCalledTimes(3);
    expect(queue.getSnapshot().failed).toBe(0);
    await vi.advanceTimersByTimeAsync(9000);
    expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls.every(([item]) => item.id === "a")).toBe(true);
    // Every unsent rating counts once the queue gives up on the first one.
    expect(queue.getSnapshot()).toMatchObject({ pending: 2, failed: 2, idle: false });
  });

  test("treats an unsuccessful result like a thrown error", async () => {
    const send = vi
      .fn<(item: Item) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, message: "暫時無法儲存" })
      .mockResolvedValueOnce({ ok: true });
    const queue = createSubmitQueue<Item>({ send });
    queue.enqueue({ id: "a" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(queue.getSnapshot().idle).toBe(true);
  });

  test("retry() sends the failed item at once and clears the failure", async () => {
    let online = false;
    const send = vi.fn<(item: Item) => Promise<SendResult>>(async () => {
      if (!online) throw new Error("offline");
      return { ok: true };
    });
    const queue = createSubmitQueue<Item>({ send });
    queue.enqueue({ id: "a" });
    await vi.advanceTimersByTimeAsync(13_000);
    expect(queue.getSnapshot().failed).toBe(1);

    online = true;
    queue.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(send.mock.calls.at(-1)?.[0].id).toBe("a");
    expect(queue.getSnapshot()).toEqual({ pending: 0, slow: 0, failed: 0, idle: true });
  });

  test("keeps retrying every 30 seconds after it reports a failure", async () => {
    let online = false;
    const send = vi.fn<(item: Item) => Promise<SendResult>>(async () => {
      if (!online) throw new Error("offline");
      return { ok: true };
    });
    const queue = createSubmitQueue<Item>({ send });
    queue.enqueue({ id: "a" });
    await vi.advanceTimersByTimeAsync(13_000);
    expect(send).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(send).toHaveBeenCalledTimes(5);

    online = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(queue.getSnapshot().idle).toBe(true);
  });

  test("marks ratings as slow only after three seconds", async () => {
    const slow = deferred();
    const queue = createSubmitQueue<Item>({ send: () => slow.promise });
    const seen: number[] = [];
    queue.subscribe(() => seen.push(queue.getSnapshot().slow));
    queue.enqueue({ id: "a" });
    await vi.advanceTimersByTimeAsync(2999);
    expect(queue.getSnapshot().slow).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(queue.getSnapshot().slow).toBe(1);
    expect(seen).toContain(1);

    slow.resolve({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.getSnapshot().slow).toBe(0);
  });

  test("returns the same snapshot object until something changes", () => {
    const queue = createSubmitQueue<Item>({ send: () => new Promise(() => {}) });
    const first = queue.getSnapshot();
    expect(queue.getSnapshot()).toBe(first);
    queue.enqueue({ id: "a" });
    expect(queue.getSnapshot()).not.toBe(first);
  });
});

test("reports and drops a permanent failure before sending the next item", async () => {
  const rejected = { ok: false, message: "already reviewed", permanent: true } as const;
  const send = vi.fn(async (id: string) =>
    id === "a" ? rejected : { ok: true as const },
  );
  const onPermanentFailure = vi.fn();
  const queue = createSubmitQueue({ send, onPermanentFailure });
  queue.enqueue("a");
  queue.enqueue("b");

  await Promise.resolve();
  await Promise.resolve();
  expect(onPermanentFailure).toHaveBeenCalledExactlyOnceWith("a", rejected.message);
  expect(send.mock.calls).toEqual([["a"], ["b"]]);
  expect(queue.getSnapshot()).toMatchObject({ idle: true, failed: 0 });
});
