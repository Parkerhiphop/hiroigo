import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteExample, saveExample, updateCard } from "./edit-actions";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUserId: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: mocks.getUserId }));

const cardId = "11111111-1111-1111-1111-111111111111";
const otherId = "22222222-2222-2222-2222-222222222222";
const stored = {
  id: cardId,
  type: "vocab",
  lemma: "傳染病",
  reading: "でんせんびょう",
  pattern: null,
  text: null,
  meaning_zh: "傳染病",
  dedupe_key: "old",
  updated_at: "version",
};

function response(data: unknown, error: unknown = null) {
  const result = Promise.resolve({ data, error });
  const query = {
    then: result.then.bind(result),
    maybeSingle: vi.fn(() => result),
    range: vi.fn(() => result),
  };
  const builder = Object.assign(query, {
    select: vi.fn(() => builder),
    update: vi.fn(() => builder),
    neq: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    in: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    order: vi.fn(() => builder),
  });
  mocks.from.mockReturnValueOnce(builder);
  return builder;
}

function edit(lemma = stored.lemma, meaning = "意思") {
  const form = new FormData();
  form.set("lemma", lemma);
  form.set("reading", stored.reading);
  form.set("meaningZh", meaning);
  form.set("type", "grammar");
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUserId.mockResolvedValue("owner");
});

describe("updateCard", () => {
  it("requires authentication", async () => {
    mocks.getUserId.mockResolvedValue(null);
    expect(await updateCard(cardId, edit())).toMatchObject({ message: "請先登入。" });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("reports a card missing on the initial read", async () => {
    response(null);
    expect(await updateCard(cardId, edit())).toMatchObject({
      message: "找不到這張卡片。",
    });
  });

  it("reports a concurrent card change when the guarded update matches zero rows", async () => {
    response(stored);
    const write = response(null);
    expect(await updateCard(cardId, edit())).toEqual({
      status: "error",
      message: "卡片剛剛有變動，請再試一次。",
    });
    expect(write.eq).toHaveBeenCalledWith("updated_at", stored.updated_at);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("uses the stored type and meaning to validate the edit", async () => {
    response(stored);
    expect(await updateCard(cardId, edit(stored.lemma, ""))).toMatchObject({
      status: "invalid",
      fieldErrors: { meaningZh: "請填寫中文意思" },
    });
    response({ ...stored, meaning_zh: "" });
    const write = response({ id: cardId });
    expect(await updateCard(cardId, edit(stored.lemma, ""))).toEqual({ status: "ok" });
    expect(write.update).toHaveBeenCalledWith({ meaning_zh: null, notes: null });
  });

  it("returns the existing card without writing on a duplicate", async () => {
    const read = response(stored);
    response({ id: otherId });
    expect(await updateCard(cardId, edit("伝染病"))).toEqual({
      status: "duplicate",
      cardId: otherId,
    });
    expect(read.update).not.toHaveBeenCalled();
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });

  it("looks up the conflicting card after a 23505", async () => {
    response(stored);
    response(null);
    response([]);
    response(null, { code: "23505" });
    response({ id: otherId });
    expect(await updateCard(cardId, edit("伝染病"))).toEqual({
      status: "duplicate",
      cardId: otherId,
    });
  });

  it("links matching old lookups before updating and leaves ambiguous homographs alone", async () => {
    response(stored);
    response(null);
    response([
      {
        id: "exact",
        kind: "vocab",
        lemma_key: stored.lemma,
        reading_key: stored.reading,
      },
      { id: "blank", kind: "vocab", lemma_key: stored.lemma, reading_key: "" },
      { id: "other", kind: "vocab", lemma_key: stored.lemma, reading_key: "ほか" },
    ]);
    response([{ lemma: stored.lemma, reading: "ほか" }]);
    const link = response(null);
    const write = response({ id: cardId });
    expect(await updateCard(cardId, edit("伝染病"))).toEqual({ status: "ok" });
    expect(link.in).toHaveBeenCalledWith("id", ["exact"]);
    expect(link.is).toHaveBeenCalledWith("card_id", null);
    expect(link.update.mock.invocationCallOrder[0]).toBeLessThan(
      write.update.mock.invocationCallOrder[0],
    );
    expect(write.update).toHaveBeenCalledWith({
      lemma: "伝染病",
      dedupe_key: "vocab\u001f伝染病\u001fでんせんびょう",
      meaning_zh: "意思",
      notes: null,
      dict_entry_id: null,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/cards", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/review");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/history");
  });
});

describe("example actions", () => {
  const form = new FormData();
  form.set("snippet", "雨が降る。");

  it("rejects a normalized duplicate on the card", async () => {
    response({ id: cardId });
    response([{ id: otherId, snippet: "雨 が降る！" }]);
    expect(await saveExample(cardId, null, form)).toMatchObject({
      message: "這句已經在這張卡裡了",
    });
  });

  it("reports a concurrent example change when the guarded update matches zero rows", async () => {
    response({ id: cardId });
    response([{ id: otherId, snippet: "雪が降る。" }]);
    const write = response(null);
    expect(await saveExample(cardId, otherId, form)).toEqual({
      status: "error",
      message: "例句剛剛有變動，請再試一次。",
    });
    expect(write.eq).toHaveBeenCalledWith("id", otherId);
    expect(write.eq).toHaveBeenCalledWith("card_id", cardId);
    expect(write.eq).toHaveBeenCalledWith("snippet", "雪が降る。");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a missing example when it is absent on the initial read", async () => {
    response({ id: cardId });
    response([]);
    expect(await saveExample(cardId, otherId, form)).toEqual({
      status: "error",
      message: "找不到這句例句。",
    });
  });

  it("reports a missing example when a delete matches zero rows", async () => {
    const remove = response(null);
    expect(await deleteExample(cardId, otherId)).toMatchObject({
      message: "找不到這句例句。",
    });
    expect(remove.eq).toHaveBeenCalledWith("id", otherId);
    expect(remove.eq).toHaveBeenCalledWith("card_id", cardId);
  });
});
