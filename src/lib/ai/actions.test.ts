import { beforeEach, expect, it, vi } from "vitest";

import { dedupeKey } from "@/lib/cards/dedupe";
import { bumpLookupKeys } from "@/lib/lookup/bump";
import { recordLookupInput } from "@/lib/lookup/history";

import {
  analyzeInput,
  readStoredAnalysis,
  saveSuggestedCards,
  translateToJapanese,
} from "./actions";
import { fakeAnalyzeOutput, FakeAiProvider } from "./fake";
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
vi.mock("@/lib/cards/queries", () => ({ loadVisibleCardTags: vi.fn() }));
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

function save(kind?: string, index = "0") {
  const form = new FormData();
  form.set("sourceId", "source-id");
  form.set("index", index);
  if (kind) form.set("kind", kind);
  form.set("lemma", "untrusted lemma");
  form.set("reading", "untrusted reading");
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
    ...fakeAnalyzeOutput("生物"),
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
  expect(await save("vocab")).toMatchObject({
    status: "duplicate",
    cardId: "existing-card",
  });
});

it("rebuilds a vocabulary card from the stored word and original input", async () => {
  const output = fakeAnalyzeOutput("振り替えて。");
  output.result.words = [
    {
      surface: "振り替えて",
      reading: "ふりかえて",
      baseForm: "振り替える",
      baseReading: "ふりかえる",
      meaningZh: "改換",
      partOfSpeech: "動詞",
      inflection: "て形",
    },
  ];
  source("analyze", output);
  const query = (data: unknown) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data }),
  });
  db.from.mockReturnValueOnce(query({ id: "deck-id" }));
  const insert = vi.fn().mockReturnThis();
  db.from.mockReturnValueOnce({
    insert,
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "card-id" } }),
  });
  const context = vi.fn().mockResolvedValue({ error: null });
  db.from.mockReturnValueOnce({ insert: context });
  db.from.mockReturnValueOnce(query(null));
  expect(await save("vocab")).toMatchObject({ status: "saved", cardId: "card-id" });
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      lemma: "振り替える",
      reading: "ふりかえる",
      notes: "動詞",
      meaning_zh: "改換",
    }),
  );
  expect(context).toHaveBeenCalledWith(
    expect.objectContaining({ snippet: input, translation: null }),
  );
});

it("rejects a missing analysis index and an inflected old word without its base reading", async () => {
  const output = fakeAnalyzeOutput("振り替えて。");
  source("analyze", output);
  expect(await save("grammar", "99")).toEqual({
    status: "error",
    message: "找不到這張建議卡片。",
  });
  output.result.words = [
    {
      surface: "振り替えて",
      reading: "ふりかえて",
      baseForm: "振り替える",
      baseReading: "",
      meaningZh: "改換",
      partOfSpeech: "動詞",
      inflection: "て形",
    },
  ];
  source("analyze", output);
  expect(await save("vocab")).toEqual({
    status: "error",
    message: "這次解析太舊，請重新解析。",
  });
  expect(db.from).toHaveBeenCalledTimes(2);
});

const replayText = "振り替えて。";
const createdAt = "2026-12-18T12:04:00Z";

function storedSource(output: unknown) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { id: "newest-source", created_at: createdAt, ai_output: output },
      error: null,
    }),
  };
  db.from.mockReturnValueOnce(query);
  return query;
}

it("reads the newest exact analyze source excluding empty placeholders, with current saved cards", async () => {
  const query = storedSource(fakeAnalyzeOutput(replayText));
  const cards = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({
      data: [
        {
          id: "saved",
          dedupe_key: dedupeKey({
            type: "vocab",
            lemma: "振り替える",
            reading: "ふりかえる",
          }),
        },
      ],
    }),
  };
  db.from.mockReturnValueOnce(cards);
  const result = await readStoredAnalysis(replayText);
  expect(result).toMatchObject({
    createdAt,
    view: {
      sourceId: "newest-source",
      summaryZh: "解析完成：振り替えて。",
      partial: false,
      words: expect.arrayContaining([
        expect.objectContaining({ baseForm: "振り替える", cardId: "saved" }),
      ]),
    },
  });
  expect(query.eq).toHaveBeenCalledWith("kind", "analyze");
  expect(query.eq).toHaveBeenCalledWith("raw_input", replayText);
  expect(query.neq).toHaveBeenCalledWith("ai_output", "{}");
  expect(query.order).toHaveBeenCalledWith("created_at", { ascending: false });
  expect(query.limit).toHaveBeenCalledWith(1);
  expect(cards.in).toHaveBeenCalledWith("dedupe_key", expect.any(Array));
  expect(bumpLookupKeys).not.toHaveBeenCalled();
  expect(recordLookupInput).not.toHaveBeenCalled();
  expect(resolveAiProvider).not.toHaveBeenCalled();
  expect(logAnalyzeUsage).not.toHaveBeenCalled();
});

it("treats unreadable stored analysis as missing", async () => {
  storedSource({ result: "obsolete" });
  expect(await readStoredAnalysis(replayText)).toBeNull();
  expect(db.from).toHaveBeenCalledTimes(1);
});

it("recognizes partial results and parses old words without baseReading", async () => {
  const output = fakeAnalyzeOutput(replayText);
  output.result.summaryZh = "";
  const { baseReading: _baseReading, ...legacyWord } = output.result.words[0];
  void _baseReading;
  storedSource({ ...output, result: { ...output.result, words: [legacyWord] } });
  db.from.mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [] }),
  });
  expect(await readStoredAnalysis(replayText)).toMatchObject({
    view: { partial: true, words: [{ baseReading: "" }] },
  });
});

it("clears misses translation even if the provider returns one", async () => {
  const provider = new FakeAiProvider();
  const output = fakeAnalyzeOutput("霞鯨縫を。");
  vi.spyOn(provider, "complete").mockResolvedValue({
    ok: true,
    text: JSON.stringify({
      ...output,
      result: { ...output.result, translationZh: "不應顯示的譯文" },
    }),
    usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
  });
  vi.mocked(resolveAiProvider).mockReturnValue({ ok: true, provider });
  vi.mocked(bumpLookupKeys).mockResolvedValue(new Map());
  const insert = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "source-id" } }),
  });
  db.from.mockReturnValueOnce({ insert }).mockReturnValueOnce({
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [] }),
  });
  const form = new FormData();
  form.set("input", "霞鯨縫を。");
  form.set("mode", "misses");
  form.set("misses", JSON.stringify(["霞鯨縫"]));
  expect(await analyzeInput(null, form)).toMatchObject({
    status: "ok",
    view: { partial: true, translationZh: "" },
  });
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      ai_output: expect.objectContaining({
        result: expect.objectContaining({ summaryZh: "", translationZh: "" }),
      }),
    }),
  );
});

it.each([null, { message: "read failed" }])(
  "treats a missing row or query error as no stored analysis (%j)",
  async (error) => {
    const query = storedSource({});
    query.maybeSingle.mockResolvedValueOnce({ data: null, error });
    expect(await readStoredAnalysis(replayText)).toBeNull();
    expect(db.from).toHaveBeenCalledTimes(1);
  },
);

it.each([
  ["傳染病", "伝染病", "full"],
  ["傳染病が流行っている。", "伝染病が流行っている。", "misses"],
  ["我想學日文，你呢？", "我想學日文，你呢？", "full"],
] as const)(
  "normalizes the analysis prompt and records for %s",
  async (original, normalized, mode) => {
    const provider = new FakeAiProvider();
    const output = fakeAnalyzeOutput("傳染病");
    output.result.words = [
      {
        surface: "傳染病",
        baseForm: "傳染病",
        meaningZh: "傳染病",
        reading: "でんせんびょう",
        baseReading: "でんせんびょう",
        partOfSpeech: "名詞",
        inflection: "",
      },
    ];
    const complete = vi.spyOn(provider, "complete").mockResolvedValue({
      ok: true,
      text: JSON.stringify(output),
      usage: { provider: "fake", model: "fake", inputTokens: 0, outputTokens: 0 },
    });
    vi.mocked(resolveAiProvider).mockReturnValue({ ok: true, provider });
    vi.mocked(bumpLookupKeys).mockResolvedValue(new Map());
    const insert = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: "source-id" } }),
    });
    db.from.mockReturnValueOnce({ insert }).mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: [] }),
    });
    const form = new FormData();
    form.set("input", original);
    form.set("mode", mode);
    form.set("misses", JSON.stringify(["傳染病"]));
    expect(await analyzeInput(null, form)).toMatchObject({
      status: "ok",
      view: { words: [{ surface: "伝染病", baseForm: "伝染病", meaningZh: "傳染病" }] },
    });
    const request = complete.mock.calls[0][0];
    expect(request.system).toContain("伝染病");
    expect(request.user).toContain(normalized);
    if (mode === "misses") expect(request.user).toContain("- 伝染病\n");
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ raw_input: normalized }),
    );
    if (original.startsWith("我")) {
      expect(recordLookupInput).not.toHaveBeenCalled();
    } else {
      expect(recordLookupInput).toHaveBeenCalledWith(db, "user-id", normalized);
      expect(bumpLookupKeys).toHaveBeenCalledWith(db, [
        { lemmaKey: "伝染病", readingKey: "でんせんびょう" },
      ]);
    }
    const stored = storedSource({});
    await readStoredAnalysis(original);
    expect(stored.eq).toHaveBeenCalledWith("raw_input", normalized);
  },
);
