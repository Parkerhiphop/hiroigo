/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AnalyzePanel } from "@/components/analyze/analyze-panel";
import {
  analyzeInput,
  readStoredAnalysis,
  saveSuggestedCards,
  translateToJapanese,
} from "@/lib/ai/actions";
import type { AnalyzeView, SaveActionState, TranslateActionState } from "@/lib/ai/view";
import {
  saveDictionaryCard,
  saveManualCard,
  type DictionaryCardState,
} from "@/lib/dictionary/actions";
import { listTagOptions } from "@/lib/cards/tag-actions";
import { translateSentence } from "@/lib/translate/actions";
import { formatAppDateTime } from "@/lib/time";
import { lookupUnmatchedSpans, matchLocalSentence } from "@/lib/analyze/actions";
import {
  openLookupCard,
  lookupVersions,
  downloadLookupIndex,
  lookupDictionary,
  searchLookup,
  type LookupMatch,
  type LookupResult,
} from "@/lib/lookup/actions";

vi.mock("@/components/tts/speak-button", () => ({
  RateControl: () => <div role="group" aria-label="語速" />,
  SpeakButton: ({ text }: { text: string }) => <button aria-label={`朗讀：${text}`} />,
}));
vi.mock("@/lib/tokenize/load", async () => {
  const { fakeTokenizer } = await import("@/lib/tokenize/fake");
  return { loadTokenizer: async () => fakeTokenizer };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock("@/lib/ai/actions", () => ({
  analyzeInput: vi.fn(),
  readStoredAnalysis: vi.fn(),
  translateToJapanese: vi.fn(),
  saveSuggestedCards: vi.fn(),
}));
vi.mock("@/lib/dictionary/actions", () => ({
  saveDictionaryCard: vi.fn(),
  saveManualCard: vi.fn(),
}));
vi.mock("@/lib/translate/actions", () => ({
  translateCardFields: vi.fn(),
  translateSentence: vi.fn(),
}));
vi.mock("@/lib/analyze/actions", () => ({
  lookupUnmatchedSpans: vi.fn(),
  matchLocalSentence: vi.fn(),
}));
vi.mock("@/lib/cards/tag-actions", () => ({
  applyCardTags: vi.fn(),
  listTagOptions: vi.fn(),
  readSavedCardTags: vi.fn().mockResolvedValue({ ok: true, tags: {} }),
}));
vi.mock("@/lib/lookup/actions", () => ({
  searchLookup: vi.fn(),
  openLookupCard: vi.fn(),
  lookupVersions: vi.fn(),
  downloadLookupIndex: vi.fn(),
  lookupDictionary: vi.fn(),
}));

const savedMatch: LookupMatch = {
  cardId: "saved-card",
  type: "vocab",
  headline: "諦める",
  reading: "あきらめる",
  meaning: "放棄",
  lookupCount: 0,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(translateSentence).mockResolvedValue({
    status: "ok",
    translationZh: "Google 譯文",
  });
  vi.useFakeTimers();
  vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function renderLookup(query = "あきら") {
  render(<AnalyzePanel />);
  const input = screen.getByRole("textbox", { name: "日文" });
  fireEvent.change(input, { target: { value: query } });
  return input;
}

async function finishDebounce() {
  await act(async () => vi.advanceTimersByTimeAsync(200));
}

test.each([{ isComposing: true }, { keyCode: 229 }])(
  "leaves IME Enter to the input method (%j)",
  async (imeEvent) => {
    vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
    const input = renderLookup("ぬぺぽぴ");
    await finishDebounce();
    expect(screen.getByText("沒有符合的卡片，字典也查不到")).toBeTruthy();
    expect(screen.getByRole("button", { name: "手動建卡" })).toBeTruthy();

    expect(fireEvent.keyDown(input, { key: "Enter", ...imeEvent })).toBe(true);
    expect(HTMLFormElement.prototype.requestSubmit).not.toHaveBeenCalled();
    expect(analyzeInput).not.toHaveBeenCalled();
  },
);

test("keeps the AI action below the manual form and restores both buttons on cancel", async () => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
  renderLookup("ぬぺぽぴ");
  await finishDebounce();

  const manualButton = { name: "手動建卡" };
  const aiButton = { name: "用 AI 解析" };
  const quietAiButton = { name: "改用 AI 解析" };
  expect(screen.getByRole("button", aiButton)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", manualButton));

  const form = screen.getByRole("form", manualButton);
  const quietAi = screen.getByRole("button", quietAiButton);
  expect(form.compareDocumentPosition(quietAi)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.queryByRole("button", aiButton)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(screen.queryByRole("form", manualButton)).toBeNull();
  expect(screen.queryByRole("button", quietAiButton)).toBeNull();
  expect(screen.getByRole("button", manualButton)).toBeTruthy();
  expect(screen.getByRole("button", aiButton)).toBeTruthy();
});

test("requests AI on Enter when the lookup has no matches", async () => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
  const input = renderLookup("ぬぺぽぴ");
  await finishDebounce();

  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(HTMLFormElement.prototype.requestSubmit).toHaveBeenCalledOnce();
});

test.each([
  ["added", "✓ 已加入"],
  ["duplicate", "已經有這張卡"],
] as const)("keeps AI available after a manual card is %s", async (status, message) => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
  vi.mocked(saveManualCard).mockResolvedValue({ status, cardId: "manual-card" });
  renderLookup("ぬぺぽぴ");
  await finishDebounce();
  fireEvent.click(screen.getByRole("button", { name: "手動建卡" }));
  const form = screen.getByRole("form", { name: "手動建卡" });
  await act(async () => fireEvent.submit(form));

  expect(screen.getByRole("status").textContent).toContain(message);
  fireEvent.click(screen.getByRole("button", { name: "改用 AI 解析" }));
  expect(HTMLFormElement.prototype.requestSubmit).toHaveBeenCalledOnce();
});

test("leaves IME arrow keys to the input method without moving the selection", async () => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [savedMatch], dictionary: [] });
  const input = renderLookup();
  await finishDebounce();

  for (const key of ["ArrowDown", "ArrowUp"]) {
    expect(fireEvent.keyDown(input, { key, isComposing: true })).toBe(true);
    expect(screen.getByRole("option", { selected: true }).textContent).toContain(
      "諦める",
    );
  }
});

test("ignores Enter during the debounce and while the lookup is in flight", async () => {
  const lookup = Promise.withResolvers<LookupResult>();
  vi.mocked(searchLookup).mockReturnValue(lookup.promise);
  const input = renderLookup();

  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(searchLookup).not.toHaveBeenCalled();
  await finishDebounce();
  expect(searchLookup).toHaveBeenCalledWith("あきら");
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(HTMLFormElement.prototype.requestSubmit).not.toHaveBeenCalled();
  expect(analyzeInput).not.toHaveBeenCalled();
  expect(openLookupCard).not.toHaveBeenCalled();

  await act(async () => lookup.resolve({ matches: [savedMatch], dictionary: [] }));
  expect(screen.getByRole("option", { selected: true }).textContent).toContain("諦める");
});

test("discards a late response for an older query", async () => {
  const older = Promise.withResolvers<LookupResult>();
  vi.mocked(searchLookup)
    .mockReturnValueOnce(older.promise)
    .mockResolvedValueOnce({ matches: [], dictionary: [] });
  const input = renderLookup();
  await finishDebounce();

  fireEvent.change(input, { target: { value: "ぬぺぽぴ" } });
  await finishDebounce();
  expect(searchLookup).toHaveBeenLastCalledWith("ぬぺぽぴ");
  expect(screen.getByText("沒有符合的卡片，字典也查不到")).toBeTruthy();

  await act(async () => older.resolve({ matches: [savedMatch], dictionary: [] }));
  expect(screen.queryByRole("option", { name: /諦める/ })).toBeNull();
  expect(screen.getByText("沒有符合的卡片，字典也查不到")).toBeTruthy();
});

test.each([
  ["saved", "✓ 已收藏", "查看卡片"],
  ["duplicate", "✓ 已收藏", "查看"],
] as const)(
  "links a %s suggestion after retrying a failed save",
  async (status, label, link) => {
    vi.mocked(analyzeInput).mockResolvedValue({
      status: "ok",
      view: {
        sourceId: "test-source",
        summaryZh: "解析完成",
        translationZh: "",
        words: [
          {
            index: 0,
            cardId: "word-card",
            surface: "試験",
            reading: "しけん",
            baseForm: "試験",
            baseReading: "しけん",
            partOfSpeech: "名詞",
            meaningZh: "考試",
            inflection: "",
            lookupCount: 1,
          },
          {
            index: 1,
            cardId: null,
            surface: "振り替えて",
            reading: "ふりかえて",
            baseForm: "振り替える",
            baseReading: "ふりかえる",
            partOfSpeech: "動詞",
            meaningZh: "改換",
            inflection: "て形",
            lookupCount: 0,
          },
        ],
        grammarPoints: [
          {
            index: 0,
            cardId: null,
            surface: "わけにもいかない",
            pattern: "〜わけにはいかない",
            meaningZh: "不能",
            noteZh: "補充",
          },
        ],
        corrections: [],
        register: null,
        suggestions: ["試験", "昨日、映画を見ました。"].map((headline, index) => ({
          index,
          type: index ? "sentence" : "vocab",
          typeLabel: index ? "句子" : "單字",
          headline,
          reading: "",
          meaningZh: "測試",
          notes: "",
          spoken: headline,
          cardId: null,
        })),
      },
    });
    const firstSave = Promise.withResolvers<SaveActionState>();
    vi.mocked(saveSuggestedCards)
      .mockReturnValueOnce(firstSave.promise)
      .mockResolvedValue({ status, cardId: "sentence-card" });
    const { container } = render(<AnalyzePanel />);
    fireEvent.change(screen.getByRole("textbox", { name: "日文" }), {
      target: { value: "試験" },
    });
    vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
    await finishDebounce();
    await act(async () => fireEvent.submit(container.querySelector("form")!));
    expect(screen.queryByRole("heading", { name: "建議卡片" })).toBeNull();
    expect(screen.getAllByRole("group", { name: "語速" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "朗讀：しけん" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "朗讀：ふりかえて" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "收藏：振り替える" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "朗讀：わけにもいかない" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "朗讀：昨日、映画を見ました。" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "收藏：〜わけにはいかない" })).toBeTruthy();
    expect(screen.getByText("✓ 已收藏")).toBeTruthy();
    const sentence = screen.getByRole("button", { name: "收藏：昨日、映画を見ました。" });
    await act(async () => fireEvent.submit(sentence.closest("form")!));
    expect(sentence.textContent).toBe("儲存中…");
    expect(sentence).toHaveProperty("disabled", true);
    await act(async () =>
      firstSave.resolve({ status: "error", message: "卡片沒有存成功。" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("卡片沒有存成功。");
    const retry = screen.getByRole("button", { name: "收藏：昨日、映画を見ました。" });
    expect((retry as HTMLButtonElement).disabled).toBe(false);
    await act(async () => fireEvent.submit(retry.closest("form")!));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(vi.mocked(saveSuggestedCards).mock.calls[0]?.[1].getAll("index")).toEqual([
      "1",
    ]);
    expect(screen.getAllByText(label)).toHaveLength(2);
    expect(
      screen
        .getAllByRole("link", { name: link })
        .map((item) => item.getAttribute("href")),
    ).toContain("/cards/sentence-card?from=%2F");
    expect(screen.queryByRole("button", { name: "收藏：試験" })).toBeNull();
    expect(vi.mocked(saveSuggestedCards).mock.calls[0]?.[1].get("kind")).toBe("sentence");
  },
);

test("opens the prefilled manual form after a failed dictionary completion", async () => {
  const result = Promise.withResolvers<DictionaryCardState>();
  vi.mocked(saveDictionaryCard)
    .mockReturnValueOnce(result.promise)
    .mockResolvedValueOnce({ status: "added", cardId: "manual-card" });
  vi.mocked(searchLookup).mockResolvedValue({
    matches: [],
    dictionary: [
      {
        id: "dict-id",
        writing: "忖度",
        reading: "そんたく",
        pos: ["n"],
        gloss: "surmise",
        common: true,
      },
    ],
  });
  render(<AnalyzePanel initialInput="忖度" />);
  await finishDebounce();
  const add = screen.getByRole("button", { name: "加入卡片：忖度" });
  expect(listTagOptions).not.toHaveBeenCalled();
  await act(async () => fireEvent.submit(add.closest("form")!));
  expect(listTagOptions).toHaveBeenCalledExactlyOnceWith();
  expect(listTagOptions).toHaveBeenCalledBefore(vi.mocked(saveDictionaryCard));
  expect(screen.getByRole("button", { name: "建立中…" })).toBeTruthy();
  await act(async () => result.resolve({ status: "manual" }));
  expect(screen.getByLabelText<HTMLInputElement>("寫法").value).toBe("忖度");
  expect(screen.getByLabelText<HTMLInputElement>("讀音").value).toBe("そんたく");
  const meaning = screen.getByLabelText<HTMLInputElement>("中文意思");
  expect(meaning.value).toBe("");
  expect(meaning.placeholder).toBe("surmise");
  fireEvent.change(meaning, { target: { value: "揣測" } });
  await act(async () => fireEvent.submit(meaning.form!));
  expect(vi.mocked(saveDictionaryCard).mock.calls[1]?.[3].get("meaningZh")).toBe("揣測");
  expect(screen.getByRole("link", { name: "查看卡片" }).getAttribute("href")).toBe(
    "/cards/manual-card?from=%2F",
  );
});

test("waits for JMdict and submits only the misses from the sentence form", async () => {
  const text = "便とぬぺぽぴ。";
  const result =
    Promise.withResolvers<Awaited<ReturnType<typeof lookupUnmatchedSpans>>>();
  vi.mocked(matchLocalSentence).mockResolvedValue({
    ok: true,
    analysis: {
      text,
      matches: [],
      skip: [],
      unmatched: [
        {
          lemma: "便",
          surface: "便",
          reading: "ビン",
          partOfSpeech: "名詞",
          tokenIndex: 0,
        },
        {
          lemma: "ぬぺぽぴ",
          surface: "ぬぺぽぴ",
          reading: "",
          partOfSpeech: "名詞",
          tokenIndex: 2,
        },
      ],
    },
  });
  vi.mocked(lookupUnmatchedSpans).mockReturnValue(result.promise);
  vi.mocked(saveDictionaryCard).mockResolvedValue({
    status: "added",
    cardId: "flight-card",
  });
  render(<AnalyzePanel initialInput={text} />);
  await act(async () => vi.advanceTimersByTimeAsync(0));

  expect(screen.getByText("查字典中…")).toBeTruthy();
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "用 AI 解析沒對到的 2 處" })
      .disabled,
  ).toBe(true);

  await act(async () =>
    result.resolve({
      ok: true,
      hits: [
        {
          id: "flight-entry",
          writing: "便",
          reading: "びん",
          pos: ["n"],
          gloss: "flight",
          common: true,
        },
        null,
      ],
    }),
  );
  const add = screen.getByRole<HTMLButtonElement>("button", { name: "加入卡片：便" });
  const analyze = screen.getByRole<HTMLButtonElement>("button", {
    name: "用 AI 解析沒對到的 1 處",
  });
  expect(add.form).not.toBe(analyze.form);
  await act(async () => fireEvent.click(add));
  expect(vi.mocked(saveDictionaryCard).mock.calls[0]?.[1]).toEqual({
    writing: "便",
    reading: "びん",
  });
  expect(screen.getByText("✓ 已加入")).toBeTruthy();
  expect(analyzeInput).not.toHaveBeenCalled();

  await act(async () => fireEvent.click(analyze));
  const formData = vi.mocked(analyzeInput).mock.calls[0]?.[1];
  expect(formData?.get("misses")).toBe('["ぬぺぽぴ"]');
  expect(formData?.get("mode")).toBe("misses");
  expect(formData?.get("input")).toBe(text);
});

test("shows the translation placeholder and submit label", () => {
  render(<AnalyzePanel initialMode="ja" initialInput="可以幫我確認一下嗎" />);
  expect(screen.getByPlaceholderText("輸入中文：一個詞、一句話或一小段")).toBeTruthy();
  expect(screen.getByRole("button", { name: "翻成日文" })).toBeTruthy();
  expect(screen.queryByText("這個模式會在之後的版本開放")).toBeNull();
  expect(translateToJapanese).not.toHaveBeenCalled();
});

test("switches on submit and can analyze the same text after reverting", async () => {
  const text = "你今天想學日文嗎";
  const translation = Promise.withResolvers<TranslateActionState>();
  vi.mocked(translateToJapanese).mockReturnValue(translation.promise);
  const { container } = render(<AnalyzePanel />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
  await finishDebounce();
  expect(searchLookup).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "解析日文", pressed: true })).toBeTruthy();

  await act(async () => fireEvent.submit(container.querySelector("form")!));
  expect(
    screen.getByRole("button", { name: "日文怎麼說", pressed: true }),
  ).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "翻譯中…" })).toHaveProperty(
    "disabled",
    true,
  );
  expect(screen.getByRole("textbox")).toHaveProperty("disabled", true);
  expect(screen.getByText("看起來是中文，已改用『日文怎麼說』")).toBeTruthy();
  expect(vi.mocked(translateToJapanese).mock.calls[0]?.[1].get("input")).toBe(text);

  await act(async () => fireEvent.click(screen.getByText("改回解析日文")));
  expect(screen.getByRole("button", { name: "解析日文", pressed: true })).toBeTruthy();
  expect(vi.mocked(analyzeInput).mock.calls[0]?.[1].get("input")).toBe(text);
  expect(translateToJapanese).toHaveBeenCalledTimes(1);
  await act(async () => translation.resolve({ status: "error", message: "翻譯失敗" }));
  expect(screen.queryByText("翻譯失敗")).toBeNull();
});

test("an explicit analyze choice suppresses switching until the input is cleared", async () => {
  const { container } = render(<AnalyzePanel />);
  const form = container.querySelector("form")!;
  const input = screen.getByRole("textbox");
  fireEvent.click(screen.getByRole("button", { name: "解析日文" }));
  fireEvent.change(input, { target: { value: "這個怎麼說" } });
  await act(async () => fireEvent.submit(form));
  expect(translateToJapanese).not.toHaveBeenCalled();
  expect(vi.mocked(analyzeInput).mock.calls[0]?.[1].get("input")).toBe("這個怎麼說");
  expect(screen.getByRole("button", { name: "解析日文", pressed: true })).toBeTruthy();

  fireEvent.change(input, { target: { value: "" } });
  fireEvent.change(input, { target: { value: "你今天很累嗎" } });
  await act(async () => fireEvent.submit(form));
  expect(translateToJapanese).toHaveBeenCalledTimes(1);
});

test("matches locally at once, debounces dictionary typing, and pastes without delay", async () => {
  const versions = {
    cards: { count: 1, latest: null },
    lookups: { count: 0, latest: null },
  };
  vi.mocked(lookupVersions).mockResolvedValue(versions);
  vi.mocked(downloadLookupIndex).mockResolvedValue({
    versions,
    lookups: [],
    cards: [
      {
        id: "saved-card",
        type: "vocab",
        lemma: "諦める",
        reading: "あきらめる",
        pattern: null,
        text: null,
        meaning_zh: "放棄",
      },
    ],
  });
  vi.mocked(lookupDictionary).mockResolvedValue({
    matches: [],
    dictionary: [],
    dictionaryQuery: "走る",
  });
  render(<AnalyzePanel userId="user" />);
  await act(async () => {});
  const input = screen.getByRole("textbox", { name: "日文" });
  fireEvent.change(input, { target: { value: "あきら" } });
  expect(screen.getByRole("option", { name: /諦める/ })).toBeTruthy();
  expect(searchLookup).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "走った" } });
  await act(async () => vi.advanceTimersByTimeAsync(149));
  expect(lookupDictionary).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(lookupDictionary).toHaveBeenCalledWith("走った", "走る");
  fireEvent.paste(input);
  fireEvent.change(input, { target: { value: "食べた" } });
  await act(async () => {});
  expect(lookupDictionary).toHaveBeenLastCalledWith("食べた", "食べる");
});

test("discarding an older dictionary response preserves the newer local match", async () => {
  const versions = {
    cards: { count: 1, latest: null },
    lookups: { count: 0, latest: null },
  };
  vi.mocked(lookupVersions).mockResolvedValue(versions);
  vi.mocked(downloadLookupIndex).mockResolvedValue({
    versions,
    lookups: [],
    cards: [
      {
        id: "eat",
        type: "vocab",
        lemma: "食べる",
        reading: "たべる",
        pattern: null,
        text: null,
        meaning_zh: "吃",
      },
    ],
  });
  const older = Promise.withResolvers<Awaited<ReturnType<typeof lookupDictionary>>>();
  vi.mocked(lookupDictionary).mockReturnValue(older.promise);
  render(<AnalyzePanel userId="user" />);
  await act(async () => {});
  const input = screen.getByRole("textbox", { name: "日文" });
  fireEvent.change(input, { target: { value: "走った" } });
  await finishDebounce();
  expect(lookupDictionary).toHaveBeenCalledOnce();
  fireEvent.change(input, { target: { value: "食べた" } });
  await act(async () => {});
  expect(screen.getByRole("option", { name: /食べる/ })).toBeTruthy();
  await act(async () =>
    older.resolve({ matches: [], dictionary: [], dictionaryQuery: "走る" }),
  );
  expect(screen.getByRole("option", { name: /食べる/ })).toBeTruthy();
  expect(lookupDictionary).toHaveBeenCalledOnce();
});

test("links recent lookups to the looked-card review queue", async () => {
  const recentLookups = Promise.resolve([{ id: "recent", text: "試験", label: "單字" }]);
  await act(async () => {
    render(<AnalyzePanel recentLookups={recentLookups} />);
  });
  const review = screen.getByRole("link", { name: "複習查過的卡" });
  expect(review.getAttribute("href")).toBe("/review?looked=1");
  expect(review.nextElementSibling?.textContent).toBe("看全部");
});

test("hides recent lookup links for an empty history", async () => {
  await act(async () => {
    render(<AnalyzePanel recentLookups={Promise.resolve([])} />);
  });
  expect(screen.queryByRole("link", { name: "複習查過的卡" })).toBeNull();
});

const replayText = "明日の便に振り替えて。";
const storedView: AnalyzeView = {
  sourceId: "old-source",
  summaryZh: "上次的內容",
  translationZh: "",
  words: [],
  grammarPoints: [],
  corrections: [],
  suggestions: [],
  register: null,
};
const storedTime = "2026-12-18T12:04:00Z";

async function renderReplay() {
  vi.mocked(matchLocalSentence).mockResolvedValue({
    ok: true,
    analysis: { text: replayText, matches: [], unmatched: [], skip: [] },
  });
  render(<AnalyzePanel initialInput={replayText} />);
  await act(async () => vi.advanceTimersByTimeAsync(0));
}

test("shows the local results while reading the previous analysis, then replaces it on reanalysis", async () => {
  const stored = Promise.withResolvers<Awaited<ReturnType<typeof readStoredAnalysis>>>();
  vi.mocked(readStoredAnalysis).mockReturnValue(stored.promise);
  await renderReplay();
  expect(screen.getByText(/本機斷詞完成/)).toBeTruthy();
  expect(screen.getByText("正在讀取上次的解析…")).toBeTruthy();
  expect(matchLocalSentence).toHaveBeenCalledWith(
    expect.objectContaining({ text: replayText, replay: true }),
  );

  await act(async () => stored.resolve({ view: storedView, createdAt: storedTime }));
  expect(screen.getByText("上次 AI 解析・" + formatAppDateTime(storedTime))).toBeTruthy();
  expect(screen.getByText("上次的內容")).toBeTruthy();
  expect(analyzeInput).not.toHaveBeenCalled();

  vi.mocked(analyzeInput).mockResolvedValue({
    status: "ok",
    view: { ...storedView, sourceId: "new-source", summaryZh: "新的內容" },
  });
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "重新 AI 解析" });
  await act(async () => fireEvent.click(button));
  expect(screen.getByText("新的內容")).toBeTruthy();
  expect(screen.queryByText(/上次 AI 解析/)).toBeNull();
  expect(screen.queryByText("上次的內容")).toBeNull();
  expect(analyzeInput).toHaveBeenCalledTimes(1);
  expect(vi.mocked(analyzeInput).mock.calls[0][1].get("mode")).toBe("full");
});

test("a rejected read silently falls back to local results", async () => {
  vi.mocked(readStoredAnalysis).mockRejectedValue(new Error("read failed"));
  await renderReplay();
  expect(screen.getByText(/本機斷詞完成/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "整句交給 AI" })).toBeTruthy();
  expect(screen.queryByText(/上次 AI 解析/)).toBeNull();
  expect(screen.queryByText("正在讀取上次的解析…")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("replays lookup queries from recent history and clears the stored result on typing", async () => {
  vi.mocked(readStoredAnalysis).mockResolvedValue({
    view: storedView,
    createdAt: storedTime,
  });
  vi.mocked(searchLookup).mockResolvedValue({ matches: [savedMatch], dictionary: [] });
  await act(async () => {
    render(
      <AnalyzePanel
        recentLookups={Promise.resolve([{ id: "recent", text: "諦める", label: "單字" }])}
      />,
    );
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /諦める/ })));
  await finishDebounce();
  expect(screen.getByRole("option", { name: /諦める/ })).toBeTruthy();
  expect(screen.getByText("上次的內容")).toBeTruthy();
  expect(readStoredAnalysis).toHaveBeenCalledWith("諦める");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "試験" } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "諦める" } });
  await finishDebounce();
  expect(screen.queryByText("上次的內容")).toBeNull();
  expect(readStoredAnalysis).toHaveBeenCalledTimes(1);
});

async function renderSelected(text: string) {
  window.history.replaceState(null, "", `/?q=${encodeURIComponent(text)}&from=select`);
  render(<AnalyzePanel initialInput={text} fromSelection />);
  await finishDebounce();
}

test("a selected sentence is a counted lookup that never calls AI", async () => {
  vi.mocked(matchLocalSentence).mockResolvedValue({
    ok: true,
    analysis: { text: replayText, matches: [], unmatched: [], skip: [] },
  });
  vi.mocked(readStoredAnalysis).mockResolvedValue({
    view: storedView,
    createdAt: storedTime,
  });
  await renderSelected(replayText);
  expect(matchLocalSentence).toHaveBeenCalledTimes(1);
  expect(matchLocalSentence).toHaveBeenCalledWith(
    expect.objectContaining({ text: replayText, replay: false }),
  );
  expect(screen.getByText("上次的內容")).toBeTruthy();
  expect(analyzeInput).not.toHaveBeenCalled();
  // A reload is a replay, so it is not counted again.
  expect(window.location.search).toBe(`?q=${encodeURIComponent(replayText)}`);
});

test("a selected word opens the lookup results", async () => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [savedMatch], dictionary: [] });
  await renderSelected("諦める");
  expect(screen.getByRole("option", { name: /諦める/ })).toBeTruthy();
  expect(matchLocalSentence).not.toHaveBeenCalled();
  expect(analyzeInput).not.toHaveBeenCalled();
});

test("selected Chinese only fills the input", async () => {
  await renderSelected("這個怎麼說？");
  expect(screen.getByDisplayValue("這個怎麼說？")).toBeTruthy();
  expect(matchLocalSentence).not.toHaveBeenCalled();
  expect(searchLookup).not.toHaveBeenCalled();
  expect(translateToJapanese).not.toHaveBeenCalled();
  expect(analyzeInput).not.toHaveBeenCalled();
});

async function submitSentence(text = replayText) {
  vi.mocked(matchLocalSentence).mockResolvedValue({
    ok: true,
    analysis: { text, matches: [], unmatched: [], skip: [] },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "日文" }), {
    target: { value: text },
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "送出" })));
}

test("auto translates once, retries a failure, and resets on a new input", async () => {
  const request = Promise.withResolvers<Awaited<ReturnType<typeof translateSentence>>>();
  vi.mocked(translateSentence).mockReturnValueOnce(request.promise);
  render(<AnalyzePanel />);
  await submitSentence();
  expect(screen.getByRole("tab", { name: "Google", selected: true })).toBeTruthy();
  expect(screen.getByRole("tabpanel").textContent).toContain("翻譯中…");
  await act(async () => request.resolve({ status: "error", message: "翻譯失敗。" }));
  expect(screen.getByText("翻譯失敗。")).toBeTruthy();
  expect(screen.getByText(/本機斷詞完成/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "重試" })));
  expect(screen.getByRole("tabpanel").textContent).toContain("Google 譯文");
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "重新斷詞" })),
  );
  expect(translateSentence).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("tab", { name: "AI" }));
  expect(screen.getByRole("button", { name: "用 AI 翻譯" })).toBeTruthy();
  expect(analyzeInput).not.toHaveBeenCalled();
  await submitSentence("明日は晴れるかな。");
  expect(screen.getByRole("tab", { name: "Google", selected: true })).toBeTruthy();
  expect(translateSentence).toHaveBeenCalledTimes(3);
});

test("long input waits for the translate button", async () => {
  render(<AnalyzePanel />);
  await submitSentence("明日の便に振り替えて。".repeat(50));
  expect(translateSentence).not.toHaveBeenCalled();
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "翻譯這段" })),
  );
  expect(screen.getByRole("tabpanel").textContent).toContain("Google 譯文");
  expect(translateSentence).toHaveBeenCalledTimes(1);
});

test.each(["AI tab", "full analysis"])(
  "shares the AI request from %s without switching tabs",
  async (entry) => {
    const request = Promise.withResolvers<Awaited<ReturnType<typeof analyzeInput>>>();
    vi.mocked(analyzeInput).mockReturnValue(request.promise);
    render(<AnalyzePanel />);
    await submitSentence();
    if (entry === "AI tab") fireEvent.click(screen.getByRole("tab", { name: "AI" }));
    const button = screen.getByRole("button", {
      name: entry === "AI tab" ? "用 AI 翻譯" : "整句交給 AI",
    });
    await act(async () => fireEvent.click(button));
    expect(analyzeInput).toHaveBeenCalledTimes(1);
    expect(vi.mocked(analyzeInput).mock.calls[0][1].get("mode")).toBe("full");
    if (entry === "AI tab")
      expect(screen.getByRole("tabpanel").textContent).toContain("AI 解析中…");
    await act(async () =>
      request.resolve({
        status: "ok",
        view: { ...storedView, translationZh: "AI 譯文" },
      }),
    );
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe(
      entry === "AI tab" ? "AI" : "Google",
    );
    fireEvent.click(screen.getByRole("tab", { name: "AI" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("AI 譯文");
    expect(screen.getByText("上次的內容")).toBeTruthy();
    expect(analyzeInput).toHaveBeenCalledTimes(1);
    expect(translateSentence).toHaveBeenCalledTimes(1);
  },
);

test.each(["", "重播的譯文"])(
  "replay shows the stored translation or the AI button (%s)",
  async (translationZh) => {
    vi.mocked(readStoredAnalysis).mockResolvedValue({
      view: { ...storedView, translationZh },
      createdAt: storedTime,
    });
    await renderReplay();
    fireEvent.click(screen.getByRole("tab", { name: "AI" }));
    if (translationZh)
      expect(screen.getByRole("tabpanel").textContent).toContain(translationZh);
    else expect(screen.getByRole("button", { name: "用 AI 翻譯" })).toBeTruthy();
    expect(analyzeInput).not.toHaveBeenCalled();
    expect(translateSentence).toHaveBeenCalledTimes(1);
  },
);

test("returns to the AI translation button after an analysis error", async () => {
  vi.mocked(analyzeInput).mockResolvedValue({
    status: "error",
    message: "AI 暫時沒有回應，請再試一次。",
  });
  render(<AnalyzePanel />);
  await submitSentence();
  fireEvent.click(screen.getByRole("tab", { name: "AI" }));
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "用 AI 翻譯" })),
  );
  expect(screen.getByText("AI 暫時沒有回應，請再試一次。")).toBeTruthy();
  expect(screen.getByRole("button", { name: "用 AI 翻譯" })).toBeTruthy();
});

test("hides translation offline and restores it without another request", async () => {
  render(<AnalyzePanel />);
  await submitSentence();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await act(async () => window.dispatchEvent(new Event("offline")));
  expect(screen.queryByRole("tablist", { name: "翻譯來源" })).toBeNull();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  await act(async () => window.dispatchEvent(new Event("online")));
  expect(screen.getByRole("tabpanel").textContent).toContain("Google 譯文");
  expect(translateSentence).toHaveBeenCalledTimes(1);
});

test("does not translate a long word list", async () => {
  render(<AnalyzePanel />);
  await submitSentence("明日、便、試験、台風、飛行機、欠航、場合、振り替える");
  expect(screen.queryByRole("tablist", { name: "翻譯來源" })).toBeNull();
  expect(translateSentence).not.toHaveBeenCalled();
});

test.each([
  ["傳染病", "伝染病", "伝染病", false],
  ["傳染病があった", "伝染病があった", "伝染病がある", true],
  ["食べた", undefined, "食べる", true],
  ["伝染病", undefined, "伝染病", false],
  ["傳染病", undefined, "傳染病", false],
] as const)(
  "shows the applicable hints for %s (%s, %s)",
  async (original, convertedQuery, dictionaryQuery, base) => {
    vi.mocked(searchLookup).mockResolvedValue({
      matches: [],
      dictionary: [
        {
          id: "entry",
          writing: dictionaryQuery,
          reading: "でんせんびょう",
          pos: [],
          common: true,
          gloss: "test",
        },
      ],
      dictionaryQuery,
      convertedQuery,
    });
    const input = renderLookup(original);
    await finishDebounce();
    expect((input as HTMLTextAreaElement).value).toBe(original);
    const header = screen.getByText(/沒有符合的卡片 · 字典 JMdict/);
    expect(header.textContent?.includes("（已轉成辭書形）")).toBe(base);
    expect(header.textContent?.includes("已換成日文漢字：")).toBe(
      Boolean(convertedQuery),
    );
    if (convertedQuery)
      expect(header.querySelector('[lang="ja"]')?.textContent).toBe(convertedQuery);
  },
);

test.each([true, false])(
  "shows a card-list hint only for converted hits (%s)",
  async (converted) => {
    vi.mocked(searchLookup).mockResolvedValue({
      matches: [{ ...savedMatch, headline: converted ? "伝染病" : "傳染病" }],
      dictionary: [],
      convertedQuery: converted ? "伝染病" : undefined,
    });
    renderLookup("傳染病");
    await finishDebounce();
    expect(screen.getByText("已有的卡片").textContent?.includes("已換成日文漢字：")).toBe(
      converted,
    );
  },
);

test("tokenizes standard Japanese without changing the textarea and keeps sentence translation", async () => {
  render(<AnalyzePanel />);
  const original = "傳染病が流行っている。";
  const converted = "伝染病が流行っている。";
  await submitSentence(original);
  expect(matchLocalSentence).toHaveBeenCalledWith(
    expect.objectContaining({
      text: original,
      tokens: expect.arrayContaining([
        expect.objectContaining({ surface: "伝染病", start: 0, end: 3 }),
      ]),
    }),
  );
  expect(
    (screen.getByRole("textbox", { name: "日文" }) as HTMLTextAreaElement).value,
  ).toBe(original);
  expect(translateSentence).toHaveBeenCalledWith(converted);
});

test("prefills converted writing and saves the user's edits as typed", async () => {
  vi.mocked(searchLookup).mockResolvedValue({ matches: [], dictionary: [] });
  renderLookup("傳染鯨");
  await finishDebounce();
  fireEvent.click(screen.getByRole("button", { name: "手動建卡" }));
  const writing = screen.getByRole("textbox", { name: "寫法" }) as HTMLInputElement;
  expect(writing.value).toBe("伝染鯨");
  fireEvent.change(writing, { target: { value: "傳染鯨" } });
  await act(async () => fireEvent.submit(screen.getByRole("form", { name: "手動建卡" })));
  expect(vi.mocked(saveManualCard).mock.calls[0][1].get("lemma")).toBe("傳染鯨");
});
