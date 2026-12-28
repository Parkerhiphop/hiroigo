import { beforeEach, expect, test, vi } from "vitest";

import { submitTriage } from "./triage-actions";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), user: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => mocks }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: mocks.user }));

const cardId = "00000000-0000-4000-8000-000000000001";
const logId = "00000000-0000-4000-8000-000000000002";
const reviewedAt = "2026-01-01T00:00:00.000Z";
const rate = { kind: "rate", cardId, logId, reviewedAt, rating: 4 };

function logExists(exists: boolean) {
  mocks.from.mockImplementation((table) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: table === "card" ? { type: "vocab" } : exists ? { id: logId } : null,
        error: null,
      }),
    };
    return query;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue("user");
});

test("resends the original ID and time, treating only its own stored log as success", async () => {
  mocks.rpc.mockResolvedValue({ error: { code: "23505" } });
  logExists(true);
  expect(await submitTriage(rate)).toEqual({ ok: true });
  expect(mocks.rpc).toHaveBeenCalledWith(
    "apply_triage",
    expect.objectContaining({
      p_id: logId,
      p_reviewed_at: reviewedAt,
    }),
  );
  logExists(false);
  expect(await submitTriage(rate)).toMatchObject({ ok: false, permanent: true });
});

test("retries a missing session and rejects invalid or clearly future timestamps", async () => {
  expect(await submitTriage({ ...rate, reviewedAt: "not a date" })).toMatchObject({
    ok: false,
    permanent: true,
  });
  expect(
    await submitTriage({ ...rate, reviewedAt: "2099-01-01T00:00:00.000Z" }),
  ).toMatchObject({
    ok: false,
    permanent: true,
  });
  mocks.user.mockResolvedValue(null);
  expect(await submitTriage(rate)).toEqual({ ok: false, message: "請先登入。" });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

test("an undo that already removed its log can be resent", async () => {
  mocks.rpc.mockResolvedValue({ data: false, error: null });
  const undo = { kind: "undo", cardId, logId };
  logExists(false);
  expect(await submitTriage(undo)).toEqual({ ok: true });
  logExists(true);
  expect(await submitTriage(undo)).toMatchObject({ ok: false, permanent: true });
});
