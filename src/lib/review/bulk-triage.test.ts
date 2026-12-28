import { expect, test, vi } from "vitest";

import { runTriageChunks } from "./bulk-triage";
import { triageCards, undoTriageCards } from "./triage-actions";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), revalidate: vi.fn(), from: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => mocks }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: () => "user" }));
vi.mock("@/lib/review/triage-queries", () => ({ loadTriageCards: vi.fn() }));

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

test("sends 20 ids at a time and reports a failed chunk without dropping later chunks", async () => {
  const send = vi.fn(async (ids: string[]) =>
    ids.map((cardId) => ({ cardId, status: "skipped" as const })),
  );
  send.mockRejectedValueOnce(new Error("offline"));
  const response = await runTriageChunks(
    Array.from({ length: 41 }, (_, i) => id(i)),
    send,
  );
  expect(send.mock.calls.map(([ids]) => ids.length)).toEqual([20, 20, 1]);
  expect(response.map((part) => part?.length ?? 0)).toEqual([0, 20, 1]);
});

test("applies each card once, distinguishes already reviewed from failures, and supports partial undo", async () => {
  const ids = [id(1), id(2), id(3)];
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { type: "vocab" } }),
  };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockImplementation(async (name, args) => {
    if (name === "undo_triage") return { data: args.p_log_id !== id(3), error: null };
    if (args.p_card_id === id(2)) return { error: { code: "23505" } };
    if (args.p_card_id === id(3)) throw new Error("unavailable");
    return { error: null };
  });
  const result = await triageCards(ids, 4);
  expect(result).toMatchObject({
    ok: true,
    cards: [
      {
        cardId: ids[0],
        status: "applied",
        logId: expect.any(String),
        due: expect.any(String),
      },
      { cardId: ids[1], status: "skipped" },
      { cardId: ids[2], status: "failed" },
    ],
  });
  expect(mocks.rpc).toHaveBeenCalledTimes(3);
  expect(mocks.revalidate.mock.calls.filter(([path]) => path === "/cards")).toHaveLength(
    1,
  );
  expect(await undoTriageCards(ids)).toEqual({ ok: true, restored: ids.slice(0, 2) });
  expect(
    await triageCards(
      Array.from({ length: 21 }, (_, i) => id(i)),
      4,
    ),
  ).toMatchObject({ ok: false });
});
