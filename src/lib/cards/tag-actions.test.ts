import { expect, test, vi } from "vitest";

import { readSavedCardTags } from "./tag-actions";

const mocks = vi.hoisted(() => ({ from: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => mocks }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: () => "user" }));

test("reads only requested visible cards and filters imported deck names and system tags", async () => {
  const id = "11111111-1111-1111-1111-111111111111";
  const missing = "22222222-2222-2222-2222-222222222222";
  const inIds = vi.fn(async () => ({
    data: [{ id, tags: ["anki", "單字書", "單字書::N2", "就活"] }],
  }));
  const batches = {
    select: () => batches,
    eq: () => batches,
    order: () => batches,
    range: async () => ({ data: [{ mapping: { decks: ["單字書"] } }] }),
  };
  mocks.from.mockImplementation((name) =>
    name === "card" ? { select: () => ({ in: inIds }) } : batches,
  );
  expect(await readSavedCardTags([])).toEqual({ ok: true, tags: {} });
  expect(mocks.from).not.toHaveBeenCalled();
  expect(await readSavedCardTags([id, missing, id])).toEqual({
    ok: true,
    tags: { [id]: ["就活"] },
  });
  expect(inIds).toHaveBeenCalledWith("id", [id, missing]);
  expect(await readSavedCardTags(Array(1001).fill(id))).toMatchObject({ ok: false });
  expect(mocks.revalidatePath).not.toHaveBeenCalled();
});
