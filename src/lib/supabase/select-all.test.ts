import { describe, expect, test, vi } from "vitest";

import { createClient } from "@supabase/supabase-js";

import { selectAll } from "@/lib/supabase/select-all";

function pagedQuery<Row>(rows: Row[], secondPageError: Error | null = null) {
  const range = vi.fn(async (from: number, to: number) =>
    from === 1000 && secondPageError
      ? { data: null, error: secondPageError }
      : { data: rows.slice(from, to + 1), error: null },
  );
  const order = vi.fn(() => query);
  const query = { range, order };
  return query;
}

describe("selectAll", () => {
  test("returns an empty result after one request", async () => {
    const query = pagedQuery([]);
    expect(await selectAll(query, [{ column: "id" }])).toEqual({
      data: [],
      error: null,
    });
    expect(query.range.mock.calls).toEqual([[0, 999]]);
  });

  test("checks for another page after exactly 1000 rows", async () => {
    const rows = Array.from({ length: 1000 }, (_, id) => ({ id }));
    const query = pagedQuery(rows);
    expect(await selectAll(query, [{ column: "id" }])).toEqual({
      data: rows,
      error: null,
    });
    expect(query.range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  test("collects all three pages and applies stable ordering before reading", async () => {
    const rows = Array.from({ length: 2500 }, (_, id) => ({ id }));
    const query = pagedQuery(rows);
    expect(
      await selectAll(query, [
        { column: "created_at", ascending: false },
        { column: "id" },
      ]),
    ).toEqual({ data: rows, error: null });
    expect(query.order.mock.calls).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);
    expect(query.order.mock.invocationCallOrder[1]).toBeLessThan(
      query.range.mock.invocationCallOrder[0],
    );
    expect(query.range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [3000, 3999],
    ]);
  });

  test("propagates a page 2 error without returning partial rows", async () => {
    const error = new Error("Page 2 failed");
    const query = pagedQuery(Array.from({ length: 2500 }), error);
    const result = await selectAll(query, [{ column: "id" }]);
    expect(result.data).toBeNull();
    expect(result.error).toBe(error);
    expect(query.range).toHaveBeenCalledTimes(2);
  });

  test("allows exactly 50000 rows and fails if a further row exists", async () => {
    const rows = Array.from({ length: 50000 }, (_, id) => id);
    const exact = pagedQuery(rows);
    expect(await selectAll(exact, [{ column: "id" }])).toEqual({
      data: rows,
      error: null,
    });

    const over = pagedQuery([...rows, 50000]);
    expect(await selectAll(over, [{ column: "id" }])).toEqual({
      data: null,
      error: expect.objectContaining({ message: expect.stringContaining("50000") }),
    });
    expect(over.range).toHaveBeenCalledTimes(51);
    expect(over.range).toHaveBeenLastCalledWith(50000, 50000);
  });

  test("reads later pages concurrently, at most four at a time, in order", async () => {
    const rows = Array.from({ length: 10337 }, (_, id) => ({ id }));
    let inFlight = 0;
    let maxInFlight = 0;
    const range = vi.fn(async (from: number, to: number) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      // Later pages resolve first, so order must come from the page index.
      await new Promise((resolve) => setTimeout(resolve, 20 - ((from / 1000) % 4)));
      inFlight -= 1;
      return { data: rows.slice(from, to + 1), error: null };
    });
    const query = { range, order: vi.fn(() => query) };

    expect(await selectAll(query, [{ column: "id" }])).toEqual({
      data: rows,
      error: null,
    });
    expect(maxInFlight).toBe(4);
    // 1, 1, 2, 4, 4 pages: five round trips instead of eleven.
    expect(range.mock.calls.map(([from]) => from)).toEqual([
      0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000,
    ]);
  });

  test("returns the first failing page's error from a concurrent batch", async () => {
    const early = new Error("page 3 failed");
    const late = new Error("page 4 failed");
    const range = vi.fn(async (from: number, to: number) => {
      if (from === 3000) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { data: null, error: early };
      }
      if (from === 4000) return { data: null, error: late };
      return {
        data: Array.from({ length: to - from + 1 }, (_, i) => from + i),
        error: null,
      };
    });
    const query = { range, order: vi.fn(() => query) };
    const result = await selectAll(query, [{ column: "id" }]);
    expect(result).toEqual({ data: null, error: early });
  });

  test("sends each concurrent page with its own offset through a real PostgREST builder", async () => {
    const offsets: number[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const offset = Number(url.searchParams.get("offset"));
      offsets.push(offset);
      const length = offset < 5000 ? 1000 : 0;
      const body = Array.from({ length }, (_, i) => ({ id: offset + i }));
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const client = createClient("http://127.0.0.1:54321", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    const result = await selectAll(client.from("card").select("id"), [{ column: "id" }]);
    expect(result.error).toBeNull();
    expect(result.data?.map((row) => row.id)).toEqual(
      Array.from({ length: 5000 }, (_, i) => i),
    );
    expect([...offsets].sort((a, b) => a - b)).toEqual([
      0, 1000, 2000, 3000, 4000, 5000, 6000, 7000,
    ]);
  });
});
