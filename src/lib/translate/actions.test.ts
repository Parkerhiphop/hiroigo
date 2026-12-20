import { beforeEach, expect, test, vi } from "vitest";
import { translateSentence } from "./actions";
import { getUserId } from "@/lib/supabase/session";
import { resolveTranslator } from "./resolve";
import { translateCost } from "./cost";

const db = vi.hoisted(() => ({ from: vi.fn(), insert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: vi.fn() }));
vi.mock("./resolve", () => ({ resolveTranslator: vi.fn() }));

const translate = vi.fn();
const text = "明日の便に振り替えて。";
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getUserId).mockResolvedValue("user-id");
  vi.mocked(resolveTranslator).mockReturnValue({
    id: "fake",
    model: "fake-translate",
    translate,
  });
  db.from.mockReturnValue({ insert: db.insert });
  db.insert.mockResolvedValue({ error: null });
  translate.mockResolvedValue({ ok: true, texts: ["改到明天的班機。"] });
});

test("requires sign-in", async () => {
  vi.mocked(getUserId).mockResolvedValue(null);
  expect(await translateSentence(text)).toEqual({
    status: "error",
    message: "請先登入。",
  });
  expect(translate).not.toHaveBeenCalled();
});

test.each(["", "あ".repeat(8001)])("rejects invalid input", async (input) => {
  expect(await translateSentence(input)).toEqual({
    status: "error",
    message: "翻譯失敗。",
  });
  expect(translate).not.toHaveBeenCalled();
  expect(db.insert).not.toHaveBeenCalled();
});

test("handles missing providers", async () => {
  vi.mocked(resolveTranslator).mockReturnValue(null);
  expect(await translateSentence(text)).toEqual({
    status: "error",
    message: "翻譯失敗。",
  });
  expect(db.insert).not.toHaveBeenCalled();
});

test("translates and logs one usage event", async () => {
  expect(await translateSentence(text)).toEqual({
    status: "ok",
    translationZh: "改到明天的班機。",
  });
  expect(translate).toHaveBeenCalledWith([text]);
  expect(db.from).toHaveBeenCalledWith("usage_event");
  expect(db.insert).toHaveBeenCalledExactlyOnceWith({
    user_id: "user-id",
    kind: "translate",
    provider: "fake",
    model: "fake-translate",
    input_tokens: [...text].length,
    output_tokens: 0,
    est_cost: translateCost([...text].length),
  });
});

test("accepts the 8000 character boundary", async () => {
  expect(await translateSentence("あ".repeat(8000))).toMatchObject({ status: "ok" });
});

test("reports provider errors", async () => {
  translate.mockResolvedValue({ ok: false });
  expect(await translateSentence(text)).toEqual({
    status: "error",
    message: "翻譯失敗。",
  });
});
