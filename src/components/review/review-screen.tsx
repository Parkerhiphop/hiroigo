"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { LookupBadge, LookupLegend } from "@/components/lookup-badge";
import { SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import {
  formatInterval,
  previewSchedules,
  returnsInSession,
  scheduleRating,
  type RatingGrade,
} from "@/lib/fsrs/schedule";
import {
  reviewSubmitQueue,
  useReviewSubmitQueue,
} from "@/components/review/review-submit-queue";
import { loadReviewSummaryAction, updateNewPerDay } from "@/lib/review/actions";
import { nextReadyCard } from "@/lib/review/queue";
import type { ReviewPayload, ReviewSummary, StudyCard } from "@/lib/review/schema";
import type { QueueSnapshot } from "@/lib/review/submit-queue";
import { clipPreloader } from "@/lib/tts/clip-preload";

const RATINGS: readonly { rating: RatingGrade; label: string }[] = [
  { rating: 1, label: "再一次" },
  { rating: 2, label: "困難" },
  { rating: 3, label: "良好" },
  { rating: 4, label: "簡單" },
];

const TYPE_LABEL = { vocab: "單字", grammar: "文法", sentence: "句子" } as const;

type Mode = "home" | "front" | "back" | "done";

type SessionCard = StudyCard & { due: string | null };

function selectSession(queue: SessionCard[]) {
  const now = new Date();
  return { queue, now, next: nextReadyCard(queue, now) };
}

export function ReviewScreen({ payload }: { payload: ReviewPayload }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("home");
  const [session, setSession] = useState(() => selectSession([]));
  const [studiedExtra, setStudiedExtra] = useState<string[]>([]);
  const [seen, setSeen] = useState(0);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [submitQueue, sync] = useReviewSubmitQueue();
  const [limitError, setLimitError] = useState<string | null>(null);
  const logId = useRef("");
  const revealedAt = useRef(0);
  const sessionRef = useRef(session);
  const modeRef = useRef(mode);
  const mountedRef = useRef(false);
  sessionRef.current = session;
  modeRef.current = mode;

  const held = payload.heldNew.filter((card) => !studiedExtra.includes(card.id));

  useEffect(() => {
    mountedRef.current = true;
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select"))
        return;
      const next = sessionRef.current.next;
      if (event.key === " " && modeRef.current === "front" && next && "item" in next) {
        event.preventDefault();
        reveal();
      }
      if (modeRef.current !== "back") return;
      const rating = { "1": 1, "2": 2, "3": 3, "4": 4 }[event.key] as
        RatingGrade | undefined;
      if (!rating) return;
      event.preventDefault();
      rate(rating);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (mode !== "front" || !session.next || !("waitMs" in session.next)) return;
    const due = session.now.getTime() + session.next.waitMs;
    const timer = window.setTimeout(
      () => setSession(selectSession(session.queue)),
      Math.min(due - Date.now(), 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [mode, session]);

  function start(cards: StudyCard[]) {
    if (cards.length === 0) return;
    // Review cards are eligible for the entire Tokyo day. Learning steps use their exact due time.
    setSession(
      selectSession(
        cards.map((card) => ({
          ...card,
          due: card.fsrs && returnsInSession(card.fsrs) ? card.fsrs.due : null,
        })),
      ),
    );
    setTotal(cards.length);
    setSeen(0);
    setSummary(null);
    setSummaryError(null);
    logId.current = crypto.randomUUID();
    setMode("front");
  }

  function reveal() {
    if (modeRef.current !== "front") return;
    revealedAt.current = Date.now();
    setMode("back");
  }

  // The next card shows at once; the rating is sent by the background queue.
  function rate(rating: RatingGrade) {
    const { next, queue } = sessionRef.current;
    if (!next || !("item" in next) || modeRef.current !== "back") return;
    const { item: card, index } = next;
    const now = new Date();
    const scheduled = scheduleRating(card.fsrs, now, rating);
    reviewSubmitQueue().enqueue({
      id: logId.current,
      cardId: card.id,
      template: card.template,
      rating,
      stateBefore: scheduled.before.state,
      stateAfter: scheduled.after.state,
      reviewedAt: now.toISOString(),
      dueBefore: scheduled.before.due,
      dueAfter: scheduled.after.due,
      stabilityAfter: scheduled.after.stability,
      difficultyAfter: scheduled.after.difficulty,
      scheduledDays: scheduled.after.scheduledDays,
      elapsedDays: scheduled.after.elapsedDays,
      reps: scheduled.after.reps,
      lapses: scheduled.after.lapses,
      learningSteps: scheduled.after.learningSteps,
      durationMs: Math.max(0, Date.now() - revealedAt.current),
    });

    // apply_review stores these client-computed values, so the local snapshot
    // is what the server will hold.
    const rest = [...queue.slice(0, index), ...queue.slice(index + 1)];
    if (returnsInSession(scheduled.after)) {
      rest.push({ ...card, fsrs: scheduled.after, due: scheduled.after.due });
      setTotal((current) => current + 1);
    }
    const nextSession = selectSession(rest);
    const nextMode = nextSession.next ? "front" : "done";
    setSeen((current) => current + 1);
    setSession(nextSession);
    if (nextSession.next) logId.current = crypto.randomUUID();
    modeRef.current = nextMode;
    setMode(nextMode);
  }

  // Download the saved audio of this card and the next one before play is pressed.
  useEffect(() => {
    const preloader = clipPreloader();
    const current = session.next && "item" in session.next ? session.next : null;
    if (!preloader || !current) return;
    const rest = [
      ...session.queue.slice(0, current.index),
      ...session.queue.slice(current.index + 1),
    ];
    const upcoming = nextReadyCard(rest, session.now);
    const cards = [
      current.item,
      ...(upcoming && "item" in upcoming ? [upcoming.item] : []),
    ];
    void preloader.preload(
      cards.flatMap((item) => [
        item.frontAudioClipId,
        item.backAudioClipId,
        item.exampleAudioClipId,
      ]),
    );
  }, [session]);

  // Read the summary once every rating of this session has been saved.
  const summaryRequested = useRef(false);
  useEffect(() => {
    if (mode !== "done") {
      summaryRequested.current = false;
      return;
    }
    if (!sync.idle || summaryRequested.current) return;
    summaryRequested.current = true;
    void loadReviewSummaryAction()
      .then((result) => {
        if (!mountedRef.current) return;
        if (result.ok) setSummary(result.summary);
        else setSummaryError(result.message);
      })
      .catch(() => {
        if (mountedRef.current) setSummaryError("摘要沒有載入。");
      });
  }, [mode, sync.idle]);

  function goHome() {
    setMode("home");
    setSession(selectSession([]));
    router.refresh();
  }

  const card = session.next && "item" in session.next ? session.next.item : null;
  const waitMs = session.next && "waitMs" in session.next ? session.next.waitMs : null;
  const extra = held.slice(0, 5);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      {payload.error ? (
        <p className="text-sm text-destructive" role="alert">
          {payload.error}
        </p>
      ) : null}
      {mode === "home" ? (
        <Home
          payload={payload}
          extraCount={extra.length}
          limitError={limitError}
          onStart={() => start(payload.queue)}
          onExtra={() => {
            start(extra);
            setStudiedExtra((current) => [...current, ...extra.map((card) => card.id)]);
          }}
          onSaveLimit={async (formData) => {
            const saved = await updateNewPerDay(formData);
            if (!saved.ok) setLimitError(saved.message);
            else {
              setLimitError(null);
              router.refresh();
            }
          }}
        />
      ) : null}
      {mode !== "home" && sync.failed > 0 ? (
        <SyncFailed count={sync.failed} onRetry={() => submitQueue.retry()} />
      ) : null}
      {mode === "done" ? (
        <Done
          summary={summary}
          summaryError={summaryError}
          sessionCount={seen}
          sync={sync}
          extraCount={extra.length}
          onHome={goHome}
          onExtra={() => {
            start(extra);
            setStudiedExtra((current) => [...current, ...extra.map((card) => card.id)]);
          }}
        />
      ) : null}
      {mode === "front" && waitMs !== null ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border px-4 py-5 text-center">
          <p className="text-sm text-muted-foreground" role="status">
            還有 {session.queue.length} 張學習中的卡片，約{" "}
            {formatInterval(new Date(session.now.getTime() + waitMs), session.now)}{" "}
            後到期，時間到會自動出現。
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setSession(selectSession([]));
              setMode("done");
            }}
          >
            先到這裡
          </Button>
        </div>
      ) : null}
      {(mode === "front" || mode === "back") && card ? (
        <CardStage
          card={card}
          seen={seen}
          total={total}
          mode={mode}
          sync={sync}
          onReveal={reveal}
          onRate={rate}
        />
      ) : null}
    </div>
  );
}

function Home({
  payload,
  extraCount,
  limitError,
  onStart,
  onExtra,
  onSaveLimit,
}: {
  payload: ReviewPayload;
  extraCount: number;
  limitError: string | null;
  onStart: () => void;
  onExtra: () => void;
  onSaveLimit: (formData: FormData) => Promise<void>;
}) {
  const ready = payload.queue.length > 0;
  return (
    <>
      <header>
        <h1 className="font-display text-4xl tracking-tight">今日複習</h1>
        <p className="mt-2 text-sm text-muted-foreground">{payload.dayLabel}</p>
      </header>
      <LookupLegend />
      {payload.totalCards === 0 ? (
        <Empty
          title="先到解析頁收藏幾張卡"
          detail="收藏之後，今天到期的卡片會出現在這裡。"
          extraCount={0}
          onExtra={onExtra}
        />
      ) : ready ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat value={payload.dueCount} label="到期" />
            <Stat value={payload.newCount} label={`新卡（上限 ${payload.newPerDay}）`} />
            <Stat value={payload.completedCount} label="已完成" />
          </div>
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">到期卡片分類</h2>
            {(["vocab", "grammar", "sentence"] as const).map((type) => (
              <p
                key={type}
                className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm"
              >
                <span>{TYPE_LABEL[type]}</span>
                <span className="font-medium">{payload.byType[type]}</span>
              </p>
            ))}
          </section>
          <Button type="button" className="h-12" onClick={onStart}>
            開始複習（{payload.queue.length} 張）
          </Button>
          <p className="text-sm text-muted-foreground">
            明天到期 {payload.tomorrowDue} 張
          </p>
        </>
      ) : (
        <Empty
          title="今天沒有要複習的卡片"
          detail={
            payload.newRemaining === 0
              ? `明天到期 ${payload.tomorrowDue} 張 · 新卡今日上限 ${payload.newPerDay} 張已用完`
              : `明天到期 ${payload.tomorrowDue} 張`
          }
          extraCount={extraCount}
          onExtra={onExtra}
        />
      )}
      <SyncNote />
      <LimitForm current={payload.newPerDay} error={limitError} onSave={onSaveLimit} />
    </>
  );
}

function Empty({
  title,
  detail,
  extraCount,
  onExtra,
}: {
  title: string;
  detail: string;
  extraCount: number;
  onExtra: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-10 text-center">
      <p className="text-lg font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{detail}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-lg border px-3 text-sm"
        >
          去解析
        </Link>
        {extraCount > 0 ? (
          <Button type="button" variant="outline" onClick={onExtra}>
            多學 {extraCount} 張新卡
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function CardStage({
  card,
  seen,
  total,
  mode,
  sync,
  onReveal,
  onRate,
}: {
  card: StudyCard;
  seen: number;
  total: number;
  mode: "front" | "back";
  sync: QueueSnapshot;
  onReveal: () => void;
  onRate: (rating: RatingGrade) => void;
}) {
  const progress = total === 0 ? 0 : Math.min(100, ((seen + 1) / total) * 100);
  const preview = usePreview(mode, card);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {seen + 1} / {total}
        </p>
        {sync.slow > 0 ? (
          <p className="order-last rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
            送出中 {sync.pending}
          </p>
        ) : null}
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
          aria-hidden="true"
        >
          <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <article className="rounded-2xl border px-4 py-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs text-muted-foreground">{card.label}</p>
          <LookupBadge count={card.lookupCount} />
        </div>
        {mode === "front" ? (
          <div className="flex flex-col items-center gap-4 py-8">
            <p className="text-center text-4xl font-medium tracking-tight">
              {card.front}
            </p>
            <SpeakButton
              text={card.spokenFront}
              audioClipId={card.frontAudioClipId}
              rate={1}
              synthesize={false}
              label="播放發音"
            />
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-3xl font-medium tracking-tight">{card.headline}</h2>
                {card.reading ? (
                  <p className="mt-1 text-sm text-muted-foreground">{card.reading}</p>
                ) : null}
              </div>
              <SpeakButton
                text={card.spokenBack}
                audioClipId={card.backAudioClipId}
                rate={1}
                synthesize={false}
                label="播放發音"
              />
            </div>
            {card.meaning ? (
              <p className="text-base font-medium">意思：{card.meaning}</p>
            ) : null}
            {card.example ? (
              <div className="text-sm leading-6">
                <p className="text-xs text-muted-foreground">例句</p>
                <p>{card.example}</p>
                {card.exampleAudioClipId &&
                  card.exampleAudioClipId !== card.backAudioClipId && (
                    <SpeakButton
                      text={card.example}
                      audioClipId={card.exampleAudioClipId}
                      rate={1}
                    />
                  )}
                {card.translation ? (
                  <p className="text-muted-foreground">{card.translation}</p>
                ) : null}
              </div>
            ) : null}
            {card.source ? (
              <p className="text-xs text-muted-foreground">來源：{card.source}</p>
            ) : null}
            {card.notes ? (
              <p className="text-sm text-muted-foreground">{card.notes}</p>
            ) : null}
          </div>
        )}
      </article>
      {mode === "front" ? (
        <Button type="button" className="h-12" onClick={onReveal}>
          顯示答案（空白鍵）
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RATINGS.map((item) => {
            const label = preview
              ? `${item.label}，${formatInterval(new Date(preview.schedules[item.rating].after.due), preview.now)}`
              : item.label;
            return (
              <Button
                key={item.rating}
                type="button"
                variant={item.rating === 3 ? "default" : "outline"}
                className="h-16 flex-col"
                aria-label={label}
                onClick={() => onRate(item.rating)}
              >
                <span>{item.label}</span>
                <span className="text-xs font-normal opacity-80">
                  {preview
                    ? formatInterval(
                        new Date(preview.schedules[item.rating].after.due),
                        preview.now,
                      )
                    : ""}
                </span>
              </Button>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">按鍵 1–4 評分。空白鍵顯示答案。</p>
    </div>
  );
}

function Done({
  summary,
  summaryError,
  sessionCount,
  sync,
  extraCount,
  onHome,
  onExtra,
}: {
  summary: ReviewSummary | null;
  summaryError: string | null;
  sessionCount: number;
  sync: QueueSnapshot;
  extraCount: number;
  onHome: () => void;
  onExtra: () => void;
}) {
  if (!summary) {
    // W5 and W7: the server summary waits until every rating is saved.
    const note =
      sync.failed > 0
        ? `其餘數字會在 ${sync.failed} 筆評分送出後補上。`
        : !sync.idle
          ? `正在送出最後 ${sync.pending} 筆…`
          : (summaryError ?? "正在讀取今天的摘要…");
    return (
      <div className="flex flex-col gap-4">
        <header>
          <h1 className="font-display text-4xl tracking-tight">今天複習完了</h1>
        </header>
        <div className="rounded-2xl bg-muted px-4 py-6 text-center">
          <p className="text-4xl font-medium">{sessionCount} 張</p>
          <p className="mt-2 text-sm text-muted-foreground">這次複習</p>
        </div>
        <p className="rounded-xl bg-muted px-3 py-2 text-sm" role="status">
          {note}
        </p>
        <Button type="button" variant="outline" className="h-11" onClick={onHome}>
          回首頁
        </Button>
      </div>
    );
  }
  const max = Math.max(
    1,
    summary.ratings.again,
    summary.ratings.hard,
    summary.ratings.good,
    summary.ratings.easy,
  );
  const rows = [
    ["再一次", summary.ratings.again],
    ["困難", summary.ratings.hard],
    ["良好", summary.ratings.good],
    ["簡單", summary.ratings.easy],
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="font-display text-4xl tracking-tight">今天複習完了</h1>
      </header>
      <div className="rounded-2xl bg-muted px-4 py-6 text-center">
        <p className="text-4xl font-medium">{summary.reviewedCount} 張</p>
        <p className="mt-2 text-sm text-muted-foreground">
          今天複習 · 用時 {formatDuration(summary.durationMs)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          良好以上 {summary.goodOrBetterRatio}%
        </p>
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">評分分布</h2>
        {rows.map(([label, count]) => (
          <p
            key={label}
            className="grid grid-cols-[4rem_1fr_2rem] items-center gap-2 text-sm"
          >
            <span>{label}</span>
            <span className="h-3 overflow-hidden rounded bg-muted">
              <span
                className="block h-full bg-foreground/30"
                style={{ width: `${(count / max) * 100}%` }}
              />
            </span>
            <span className="text-right">{count}</span>
          </p>
        ))}
      </section>
      <p className="rounded-xl bg-muted px-3 py-2 text-sm">
        明天到期 {summary.tomorrowDue} 張 · 已同步
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onHome}>
          回首頁
        </Button>
        {extraCount > 0 ? (
          <Button type="button" className="h-11" onClick={onExtra}>
            多學 {extraCount} 張新卡
          </Button>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-xl bg-muted px-2 py-3 text-center">
      <p className="text-2xl font-medium">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function SyncNote() {
  return (
    <p className="rounded-full bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
      已同步
    </p>
  );
}

function LimitForm({
  current,
  error,
  onSave,
}: {
  current: number;
  error: string | null;
  onSave: (formData: FormData) => Promise<void>;
}) {
  return (
    <form action={onSave} className="flex flex-wrap items-end gap-2">
      <label
        className="flex flex-col gap-1 text-xs text-muted-foreground"
        htmlFor="new-per-day"
      >
        每日新卡上限
        <input
          id="new-per-day"
          name="newPerDay"
          type="number"
          min={0}
          max={200}
          defaultValue={current}
          className="h-10 w-24 rounded-lg border bg-background px-2 text-sm text-foreground"
        />
      </label>
      <Button type="submit" variant="outline">
        儲存上限
      </Button>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function usePreview(mode: "front" | "back", card: StudyCard) {
  return useMemo(() => {
    if (mode !== "back") return null;
    const now = new Date();
    return { now, schedules: previewSchedules(card.fsrs, now) };
  }, [mode, card]);
}

function formatDuration(ms: number): string {
  if (ms < 60_000) return "不到 1 分";
  return `${Math.round(ms / 60_000)} 分`;
}

/** W4 and W7: ratings that exhausted their quick retries. The queue keeps retrying. */
function SyncFailed({ count, onRetry }: { count: number; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2"
    >
      <div>
        <p className="text-sm font-medium">{count} 筆評分沒有送出</p>
        <p className="text-xs text-muted-foreground">已自動重試 3 次，紀錄還在這台裝置</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        重試
      </Button>
    </div>
  );
}
