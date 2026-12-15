/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { ReviewScreen } from "@/components/review/review-screen";
import { TtsProvider } from "@/components/tts/tts-provider";
import type { TtsProvider as TtsClient } from "@/lib/tts/types";
import { scheduleRating } from "@/lib/fsrs/schedule";
import { resetReviewSubmitQueue } from "@/components/review/review-submit-queue";
import { loadReviewSummaryAction, submitReview } from "@/lib/review/actions";
import { updateAutoplayAudio } from "@/lib/settings/actions";
import type { ReviewPayload, StudyCard } from "@/lib/review/schema";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/tts/speak-button", () => ({ SpeakButton: () => null }));
vi.mock("@/lib/review/actions", () => ({
  submitReview: vi.fn(),
  loadReviewSummaryAction: vi.fn(),
  updateNewPerDay: vi.fn(),
}));
vi.mock("@/lib/settings/actions", () => ({ updateAutoplayAudio: vi.fn() }));

function fakeTts() {
  return {
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    cancel: vi.fn(),
    getVoices: () => [],
    onVoicesChanged: () => () => undefined,
  } satisfies TtsClient;
}

function renderReview(
  props: { payload: ReviewPayload; autoplayAudio?: boolean },
  tts: TtsClient = fakeTts(),
) {
  return render(
    <TtsProvider provider={tts}>
      <ReviewScreen {...props} />
    </TtsProvider>,
  );
}

const card: StudyCard = {
  id: "new-card",
  type: "vocab",
  template: "recognition",
  lookupCount: 0,
  label: "單字",
  front: "諦める",
  cloze: false,
  headline: "諦める",
  reading: "あきらめる",
  meaning: "放棄",
  example: null,
  translation: null,
  notes: null,
  source: null,
  spokenFront: "諦める",
  spokenBack: "諦める",
  fsrs: null,
};

const second: StudyCard = {
  ...card,
  id: "second-card",
  front: "確かに",
  headline: "確かに",
  reading: "たしかに",
  meaning: "確實",
  spokenFront: "確かに",
  spokenBack: "確かに",
};

const payload: ReviewPayload = {
  dayLabel: "2026-12-07",
  dueCount: 0,
  newCount: 1,
  newPerDay: 10,
  newRemaining: 10,
  completedCount: 0,
  byType: { vocab: 0, grammar: 0, sentence: 0 },
  tomorrowDue: 0,
  totalCards: 1,
  queue: [card],
  heldNew: [],
  error: null,
};

const summary = {
  reviewedCount: 1,
  durationMs: 0,
  ratings: { again: 0, hard: 0, good: 0, easy: 1 },
  goodOrBetterRatio: 100,
  tomorrowDue: 0,
};

afterEach(() => {
  cleanup();
  resetReviewSubmitQueue();
  vi.resetAllMocks();
  vi.useRealTimers();
});

function start(cards: StudyCard[] = [card]) {
  renderReview({ payload: { ...payload, queue: cards, newCount: cards.length } });
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
}

function reveal() {
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
}

const ok = (rating: 1 | 2 | 3 | 4) => ({
  ok: true as const,
  duplicate: false,
  after: scheduleRating(null, new Date(), rating).after,
});

test("shows the next card at once while the rating is still sending", async () => {
  vi.mocked(submitReview).mockReturnValue(new Promise(() => {}));
  start([card, second]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /良好/ }));
  });
  expect(screen.getByText("確かに")).toBeTruthy();
  expect(screen.getByRole("button", { name: /顯示答案/ })).toBeTruthy();
  expect(submitReview).toHaveBeenCalledTimes(1);
});

test("rates each card once even with a click and a key press together", async () => {
  vi.mocked(submitReview).mockReturnValue(new Promise(() => {}));
  start([card, second]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /簡單/ }));
    fireEvent.keyDown(window, { key: "4" });
  });
  expect(submitReview).toHaveBeenCalledTimes(1);
  expect(screen.getByText("確かに")).toBeTruthy();
});

test("shows 送出中 only after a rating has waited three seconds", async () => {
  vi.useFakeTimers();
  vi.mocked(submitReview).mockReturnValue(new Promise(() => {}));
  start([card, second]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /良好/ }));
  });
  expect(screen.queryByText(/送出中/)).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(screen.getByText("送出中 1")).toBeTruthy();
});

test("keeps the same review ID through retries and shows the banner until 重試 succeeds", async () => {
  vi.useFakeTimers();
  const submit = vi.mocked(submitReview);
  submit.mockRejectedValue(new Error("network failure"));
  vi.mocked(loadReviewSummaryAction).mockResolvedValue({ ok: true, summary });

  start([card]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /簡單/ }));
  });
  expect(screen.getByRole("heading", { name: "今天複習完了" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("正在送出最後 1 筆…");

  await act(async () => vi.advanceTimersByTimeAsync(13_000));
  expect(submit).toHaveBeenCalledTimes(4);
  expect(new Set(submit.mock.calls.map(([input]) => input.id)).size).toBe(1);
  expect(screen.getByText("1 筆評分沒有送出")).toBeTruthy();
  expect(screen.getByText("其餘數字會在 1 筆評分送出後補上。")).toBeTruthy();
  expect(loadReviewSummaryAction).not.toHaveBeenCalled();

  submit.mockResolvedValue(ok(4));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "重試" }));
  });
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByText("1 筆評分沒有送出")).toBeNull();
  expect(loadReviewSummaryAction).toHaveBeenCalledTimes(1);
  expect(screen.getByText("明天到期 0 張 · 已同步")).toBeTruthy();
});

test("lets the review continue while a rating has failed", async () => {
  vi.useFakeTimers();
  vi.mocked(submitReview).mockRejectedValue(new Error("network failure"));
  start([card, second]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /良好/ }));
  });
  await act(async () => vi.advanceTimersByTimeAsync(13_000));
  expect(screen.getByText("1 筆評分沒有送出")).toBeTruthy();
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /良好/ }));
  });
  expect(screen.getByText("2 筆評分沒有送出")).toBeTruthy();
});

test("shows the learning card again only when its FSRS step is due, without waiting for the server", async () => {
  vi.useFakeTimers();
  const now = new Date("2026-12-07T03:00:00.000Z");
  vi.setSystemTime(now);
  vi.mocked(submitReview).mockReturnValue(new Promise(() => {}));
  const { after } = scheduleRating(null, now, 1);

  start([card]);
  reveal();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /再一次/ }));
  });
  expect(screen.getByText(/還有 1 張學習中的卡片/)).toBeTruthy();
  expect(screen.queryByText("諦める")).toBeNull();

  const waitMs = Date.parse(after.due) - now.getTime();
  await act(async () => vi.advanceTimersByTimeAsync(waitMs - 1));
  expect(screen.queryByText("諦める")).toBeNull();

  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByText("諦める")).toBeTruthy();
  expect(screen.queryByText("意思：放棄")).toBeNull();
});

test("auto-plays the front, then the back, when the setting is on", async () => {
  const tts = fakeTts();
  const withClip = { ...card, frontAudioClipId: "clip-1", backAudioClipId: "clip-1" };
  renderReview({ payload: { ...payload, queue: [withClip] }, autoplayAudio: true }, tts);
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  expect(tts.speak).toHaveBeenCalledTimes(1);
  expect(tts.speak).toHaveBeenLastCalledWith(
    "諦める",
    expect.objectContaining({ audioClipId: "clip-1", synthesize: false }),
  );
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
  expect(tts.speak).toHaveBeenCalledTimes(2);
});

test("stops the previous card and speaks the next one after a rating", async () => {
  const tts = fakeTts();
  const second = { ...card, id: "second", front: "忖度", spokenFront: "忖度" };
  vi.mocked(submitReview).mockResolvedValueOnce({
    ok: true,
    duplicate: false,
    after: scheduleRating(null, new Date(), 4).after,
  });
  renderReview(
    { payload: { ...payload, queue: [card, second] }, autoplayAudio: true },
    tts,
  );
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
  vi.mocked(tts.cancel).mockClear();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /簡單/ }));
  });
  expect(tts.cancel).toHaveBeenCalled();
  expect(tts.speak).toHaveBeenLastCalledWith("忖度", expect.anything());
});

test("does not speak on its own when the setting is off", () => {
  const tts = fakeTts();
  renderReview({ payload }, tts);
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
  expect(tts.speak).not.toHaveBeenCalled();
});

test("the review toggle turns auto-play off for the current card", async () => {
  vi.mocked(updateAutoplayAudio).mockResolvedValue({ ok: true });
  const tts = fakeTts();
  renderReview({ payload, autoplayAudio: true }, tts);
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  const toggle = screen.getByRole("button", { name: "卡片出現時自動發音" });
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await act(async () => {
    fireEvent.click(toggle);
  });
  expect(updateAutoplayAudio).toHaveBeenCalledWith(false);
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  vi.mocked(tts.speak).mockClear();
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
  expect(tts.speak).not.toHaveBeenCalled();
});

test("an example without its own clip still has a speak button", () => {
  renderReview({
    payload: { ...payload, queue: [{ ...card, example: "諦めずに続ける。" }] },
  });
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
  expect(screen.getByTestId("example-speak")).toBeTruthy();
});

test("the review toggle rolls back and explains when saving fails", async () => {
  vi.mocked(updateAutoplayAudio).mockResolvedValue({
    ok: false,
    message: "沒有存到，請再試一次",
  });
  renderReview({ payload, autoplayAudio: true });
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  const toggle = screen.getByRole("button", { name: "卡片出現時自動發音" });
  await act(async () => {
    fireEvent.click(toggle);
  });
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("alert").textContent).toBe("沒有存到，請再試一次");
});
