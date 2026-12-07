import { describe, expect, test, vi } from "vitest";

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
});
