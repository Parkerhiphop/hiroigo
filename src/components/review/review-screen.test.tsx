/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { ReviewScreen } from "@/components/review/review-screen";
import { scheduleRating } from "@/lib/fsrs/schedule";
import { submitReview } from "@/lib/review/actions";
import type { ReviewPayload, StudyCard } from "@/lib/review/schema";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/tts/speak-button", () => ({ SpeakButton: () => null }));
vi.mock("@/lib/review/actions", () => ({
  submitReview: vi.fn(),
  updateNewPerDay: vi.fn(),
}));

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
  vi.resetAllMocks();
  vi.useRealTimers();
});

function revealFirstCard() {
  render(<ReviewScreen payload={payload} />);
  fireEvent.click(screen.getByRole("button", { name: /開始複習/ }));
  fireEvent.click(screen.getByRole("button", { name: /顯示答案/ }));
}

test.each([
  ["a thrown action error", "沒有送出，請再試一次。"],
  ["an unsuccessful action result", "暫時無法儲存"],
])("allows a retry with the same review ID after %s", async (failure, message) => {
  const submit = vi.mocked(submitReview);
  if (failure === "a thrown action error") {
    submit.mockRejectedValueOnce(new Error("network failure"));
  } else {
    submit.mockResolvedValueOnce({ ok: false, message });
  }
  submit.mockResolvedValueOnce({
    ok: true,
    duplicate: true,
    after: scheduleRating(null, new Date(), 4).after,
    summary,
  });

  revealFirstCard();
  const easy = screen.getByRole<HTMLButtonElement>("button", { name: /簡單/ });
  await act(async () => {
    fireEvent.click(easy);
    fireEvent.keyDown(window, { key: "4" });
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("alert").textContent).toBe(message);
  expect(screen.getByText("意思：放棄")).toBeTruthy();
  expect(easy.disabled).toBe(false);

  await act(async () => {
    fireEvent.click(easy);
  });
  expect(submit).toHaveBeenCalledTimes(2);
  expect(submit.mock.calls[1][0].id).toBe(submit.mock.calls[0][0].id);
  expect(screen.getByRole("heading", { name: "今天複習完了" })).toBeTruthy();
});

test("shows the learning card again only when its FSRS step is due", async () => {
  vi.useFakeTimers();
  const now = new Date("2026-12-07T03:00:00.000Z");
  vi.setSystemTime(now);
  const { after } = scheduleRating(null, now, 1);
  vi.mocked(submitReview).mockResolvedValueOnce({
    ok: true,
    duplicate: false,
    after,
    summary,
  });

  revealFirstCard();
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
