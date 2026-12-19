import { beforeEach, expect, it, vi } from "vitest";

import { bumpLookupKeys } from "@/lib/lookup/bump";
import { recordLookupInput } from "@/lib/lookup/history";

import { saveSuggestedCards, translateToJapanese } from "./actions";
import { FakeAiProvider } from "./fake";
import { fakeTranslation } from "./fixtures";
import { resolveAiProvider } from "./resolve-provider";
import { logAnalyzeUsage } from "./usage";

const db = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/supabase/session", () => ({ getUserId: async () => "user-id" }));
vi.mock("@/lib/ai/resolve-provider", () => ({ resolveAiProvider: vi.fn() }));
vi.mock("@/lib/ai/usage", () => ({ logAnalyzeUsage: vi.fn() }));
vi.mock("@/lib/lookup/history", () => ({ recordLookupInput: vi.fn() }));
vi.mock("@/lib/lookup/bump", () => ({ bumpLookupKeys: vi.fn() }));

const input = "可以幫我確認一下嗎";
const best = "確認していただけますか。";
const suggestion = {
  type: "vocab",
  lemma: "確認",
  reading: "かくにん",
  pattern: "",
  text: "",
  meaningZh: "確認",
  notes: "",
  tags: [],
  snippet: "",
  translation: "",
  contextNote: "",
};

function source(kind: string, output: unknown) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { id: "source-id", kind, raw_input: input, ai_output: output },
    }),
  };
  db.from.mockReturnValueOnce(query);
}

function save() {
  const form = new FormData();
  form.set("sourceId", "source-id");
  form.set("index", "0");
  return saveSuggestedCards(null, form);
}

beforeEach(() => {
  vi.clearAllMocks();
  db.from.mockReset();
});

it("saves a translate suggestion with the Chinese input and best Japanese line as context", async () => {
  source("translate", {
    interpretations: [
      {
        best: { register: "丁寧語", ja: best, whyZh: "客氣地請對方確認。" },
        variants: [
          { register: "タメ口", ja: "確認してくれる？", noteZh: "對朋友說。" },
          { register: "敬語", ja: "ご確認いただけますか。", noteZh: "對客戶說。" },
        ],
      },
    ],
    suggestedCards: [suggestion],
  });
  db.from.mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "deck-id" } }),
  });
  db.from.mockReturnValueOnce({
    insert: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "card-id" } }),
  });
  const insertContext = vi.fn().mockResolvedValue({ error: null });
  db.from.mockReturnValueOnce({ insert: insertContext });

  db.from.mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null }),
  });
  expect(await save()).toMatchObject({ status: "saved", cardId: "card-id" });
  expect(insertContext).toHaveBeenCalledWith(
    expect.objectContaining({
      source_id: "source-id",
      snippet: input,
      translation: best,
    }),
  );
});

it("rejects an unknown source kind even when its output is valid analyze JSON", async () => {
  source("unknown", {
    result: {
      summaryZh: "解析完成。",
      words: [],
      grammarPoints: [],
      corrections: [],
      register: { label: "不適用", noteZh: "" },
    },
    suggestedCards: [suggestion],
  });
  expect(await save()).toEqual({ status: "error", message: "這次解析的格式無法再讀。" });
  expect(db.from).toHaveBeenCalledTimes(1);
});

it("repairs invalid translation JSON, stores the full response, and skips lookup history", async () => {
  const provider = new FakeAiProvider();
  const complete = vi.spyOn(provider, "complete").mockResolvedValueOnce({
    ok: true,
    text: "{}",
    usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
  });
  vi.mocked(resolveAiProvider).mockReturnValue({ ok: true, provider });
  const insert = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "source-id" } }),
  });
  db.from.mockReturnValueOnce({ insert }).mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [] }),
  });
  const form = new FormData();
  form.set("input", input);

  expect(await translateToJapanese(null, form)).toMatchObject({
    status: "ok",
    view: { sourceId: "source-id" },
  });
  expect(complete).toHaveBeenCalledTimes(2);
  expect(complete.mock.calls[1]?.[0]).toMatchObject({
    task: "translate",
    user: expect.stringContaining("Previous output:"),
  });
  expect(insert).toHaveBeenCalledExactlyOnceWith({
    user_id: "user-id",
    kind: "translate",
    raw_input: input,
    ai_output: fakeTranslation(input),
  });
  expect(logAnalyzeUsage).toHaveBeenCalledTimes(2);
  expect(logAnalyzeUsage).toHaveBeenLastCalledWith(
    db,
    "user-id",
    expect.anything(),
    provider,
    "translate",
  );
  expect(recordLookupInput).not.toHaveBeenCalled();
  expect(bumpLookupKeys).not.toHaveBeenCalled();
});

it("rejects overlong translation input before calling the provider", async () => {
  const form = new FormData();
  form.set("input", "字".repeat(501));
  expect(await translateToJapanese(null, form)).toEqual({
    status: "error",
    message: "一次最多 500 個字。",
  });
  expect(resolveAiProvider).not.toHaveBeenCalled();
  expect(db.from).not.toHaveBeenCalled();
});

it("returns the existing card ID when saving hits the dedupe constraint", async () => {
  source("analyze", {
    result: {
      summaryZh: "解析完成。",
      words: [],
      grammarPoints: [],
      corrections: [],
      register: { label: "不適用", noteZh: "" },
    },
    suggestedCards: [suggestion],
  });
  const query = (data: unknown) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data }),
  });
  db.from.mockReturnValueOnce(query({ id: "deck-id" }));
  db.from.mockReturnValueOnce({
    insert: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ error: { code: "23505" } }),
  });
  db.from.mockReturnValueOnce(query({ id: "existing-card" }));
  db.from.mockReturnValueOnce(query(null));
  expect(await save()).toMatchObject({ status: "duplicate", cardId: "existing-card" });
});
