"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { LookupBadge, LookupLegend } from "@/components/lookup-badge";
import { AutoplayToggle } from "@/components/settings/autoplay-toggle";
import { SpeakButton } from "@/components/tts/speak-button";
import { useJapaneseVoices, useTts } from "@/components/tts/tts-provider";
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

export type FocusOptions = {
  tags: { tag: string; cardCount: number; dueCount: number }[];
  levels: { level: number; cardCount: number; dueCount: number }[];
};

export function ReviewScreen({
  payload,
  autoplayAudio = false,
  focusOptions,
  triageCount = 0,
  startScope,
}: {
  payload: ReviewPayload;
  autoplayAudio?: boolean;
  focusOptions?: FocusOptions;
  /** New cards that have never been rated, for the quick sort entry. */
  triageCount?: number;
  /** From the URL (?scope=all): start the focused review right away. */
  startScope?: "due" | "all" | null;
}) {
  const router = useRouter();
  const [autoplay, setAutoplay] = useState(autoplayAudio);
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

  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !payload.focus || !startScope) return;
    autoStarted.current = true;
    const cards = startScope === "all" ? payload.focus.all : payload.queue;
    if (cards.length > 0) start(cards);
  }, [payload, startScope]);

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
      {mode === "home" && payload.focus ? (
        <FocusHome
          payload={payload}
          focus={payload.focus}
          onStart={(scope) =>
            start(scope === "all" ? (payload.focus?.all ?? []) : payload.queue)
          }
        />
      ) : null}
      {mode === "home" && !payload.focus ? (
        <Home
          focusOptions={focusOptions}
          triageCount={triageCount}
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
          title={payload.focus ? `重點複習：${payload.focus.label} 完成` : "今天複習完了"}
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
          autoplay={autoplay}
          onAutoplayChange={setAutoplay}
          onReveal={reveal}
          onRate={rate}
        />
      ) : null}
    </div>
  );
}

function FocusHome({
  payload,
  focus,
  onStart,
}: {
  payload: ReviewPayload;
  focus: { label: string; all: StudyCard[]; looked?: boolean };
  onStart: (scope: "due" | "all") => void;
}) {
  return (
    <>
      <header>
        <Link href="/review" className="text-sm text-muted-foreground underline">
          ← 今日複習
        </Link>
        <h1 className="mt-2 font-display text-4xl tracking-tight">
          重點複習：{focus.label}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {focus.all.length} 張 · {payload.dueCount} 張到期 · {payload.newCount} 張新卡
        </p>
      </header>
      {focus.all.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-4 py-10 text-center">
          <p className="font-medium">
            {focus.looked ? "還沒有查過又收藏的卡" : "這個範圍還沒有卡片"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {focus.looked
              ? "到查詢紀錄，把查過的字收藏起來。"
              : `到「卡片」選取幾張，加上「${focus.label}」標籤。`}
          </p>
          <Link
            href={focus.looked ? "/history?kind=unsaved" : "/cards"}
            className="mt-3 inline-flex h-10 items-center rounded-lg border px-3 text-sm"
          >
            {focus.looked ? "去查詢紀錄" : "去卡片"}
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <FocusOption
            title={`只複習到期的（${payload.queue.length} 張）`}
            detail="到期卡加上新卡，新卡不受每日上限限制。"
            disabled={payload.queue.length === 0}
            primary={payload.queue.length > 0}
            onClick={() => onStart("due")}
          />
          <FocusOption
            title={`全部練一輪（${focus.all.length} 張）`}
            detail="每張出現一次，最該複習的在前。評分照常算進複習排程。"
            primary={payload.queue.length === 0}
            onClick={() => onStart("all")}
          />
        </div>
      )}
    </>
  );
}

function FocusOption({
  title,
  detail,
  disabled,
  primary,
  onClick,
}: {
  title: string;
  detail: string;
  disabled?: boolean;
  primary: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <Button
        type="button"
        variant={primary ? "default" : "outline"}
        disabled={disabled}
        onClick={onClick}
        aria-label={`開始：${title}`}
      >
        開始
      </Button>
    </div>
  );
}

function FocusSection({
  options,
  looked,
}: {
  options: FocusOptions;
  looked: NonNullable<ReviewPayload["lookedSummary"]>;
}) {
  const levels = options.levels.filter(({ cardCount }) => cardCount > 0);
  return (
    <section aria-labelledby="focus-review" className="flex flex-col gap-2">
      <h2 id="focus-review" className="text-sm font-medium text-muted-foreground">
        重點複習
      </h2>
      <ul className="flex flex-col overflow-hidden rounded-xl border">
        <li className="border-b last:border-b-0">
          <Link
            href="/review?looked=1"
            className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 hover:bg-muted/50"
          >
            <span className="font-medium">查過的卡</span>
            <span className="shrink-0 text-sm text-muted-foreground">
              {looked.dueCount} 到期 / {looked.cardCount} 張 ›
            </span>
          </Link>
        </li>
        {options.tags.slice(0, 8).map(({ tag, cardCount, dueCount }) => (
          <li key={tag} className="border-b last:border-b-0">
            <Link
              href={`/review?${new URLSearchParams({ tag })}`}
              className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 hover:bg-muted/50"
            >
              <span className="font-medium wrap-anywhere">{tag}</span>
              <span className="shrink-0 text-sm text-muted-foreground">
                {dueCount} 到期 / {cardCount} 張 ›
              </span>
            </Link>
          </li>
        ))}
        {levels.length > 0 && (
          <li className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="mr-1 text-sm font-medium">N 級</span>
            {levels.map(({ level, cardCount }) => (
              <Link
                key={level}
                href={`/review?level=${level}`}
                className="inline-flex min-h-9 items-center rounded-full border px-3 text-sm hover:bg-muted/50"
              >
                N{level} · {cardCount}
              </Link>
            ))}
          </li>
        )}
      </ul>
    </section>
  );
}

function Home({
  focusOptions,
  triageCount,
  payload,
  extraCount,
  limitError,
  onStart,
  onExtra,
  onSaveLimit,
}: {
  focusOptions?: FocusOptions;
  triageCount: number;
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
      {focusOptions || payload.lookedSummary ? (
        <FocusSection
          options={focusOptions ?? { tags: [], levels: [] }}
          looked={payload.lookedSummary ?? { cardCount: 0, dueCount: 0 }}
        />
      ) : null}
      {triageCount > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
          <div>
            <p className="font-medium">快速分類新卡</p>
            <p className="text-sm text-muted-foreground">
              還有 {triageCount.toLocaleString("zh-TW")} 張沒複習過，先標出會的和不會的。
            </p>
          </div>
          <Link
            href="/review/triage"
            className="inline-flex h-10 shrink-0 items-center rounded-lg border px-3 text-sm"
          >
            開始分類
          </Link>
        </div>
      ) : null}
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
  autoplay,
  onAutoplayChange,
  onReveal,
  onRate,
}: {
  card: StudyCard;
  seen: number;
  total: number;
  mode: "front" | "back";
  sync: QueueSnapshot;
  autoplay: boolean;
  onAutoplayChange: (enabled: boolean) => void;
  onReveal: () => void;
  onRate: (rating: RatingGrade) => void;
}) {
  useAutoplay(card, mode, seen, autoplay);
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
        <AutoplayToggle enabled={autoplay} onChange={onAutoplayChange} variant="icon" />
      </div>
      <article className="rounded-2xl border px-4 py-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs text-muted-foreground">{card.label}</p>
          <LookupBadge count={card.lookupCount} />
        </div>
        {mode === "front" ? (
          <div className="flex flex-col items-center gap-4 py-8">
            <p lang="ja" className="text-center text-4xl font-medium tracking-tight">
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
                <h2 lang="ja" className="text-3xl font-medium tracking-tight">
                  {card.headline}
                </h2>
                {card.reading ? (
                  <p lang="ja" className="mt-1 text-sm text-muted-foreground">
                    {card.reading}
                  </p>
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
            {card.example || card.additionalExamples?.length ? (
              <div className="text-sm leading-6">
                <p className="text-xs text-muted-foreground">例句</p>
                {card.example && (
                  <div>
                    <p lang="ja" className="wrap-anywhere">
                      {card.example}
                    </p>
                    <span data-testid="example-speak" className="inline-flex">
                      <SpeakButton
                        text={card.example}
                        audioClipId={
                          card.exampleAudioClipId !== card.backAudioClipId
                            ? card.exampleAudioClipId
                            : null
                        }
                        rate={1}
                      />
                    </span>
                    {card.translation && (
                      <p className="text-muted-foreground wrap-anywhere">
                        {card.translation}
                      </p>
                    )}
                  </div>
                )}
                {card.additionalExamples?.map(
                  ({ snippet, translation, audioClipId }, index) => (
                    <div key={index} className="mt-2">
                      <p lang="ja" className="wrap-anywhere">
                        {snippet}
                      </p>
                      <SpeakButton text={snippet} audioClipId={audioClipId} rate={1} />
                      {translation && (
                        <p className="text-muted-foreground wrap-anywhere">
                          {translation}
                        </p>
                      )}
                    </div>
                  ),
                )}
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
  title,
  summary,
  summaryError,
  sessionCount,
  sync,
  extraCount,
  onHome,
  onExtra,
}: {
  title: string;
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
          <h1 className="font-display text-4xl tracking-tight">{title}</h1>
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
        <h1 className="font-display text-4xl tracking-tight">{title}</h1>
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

/**
 * Speaks each face once when it appears. `occurrence` changes after every
 * rating, so a card that returns after 再一次 is spoken again. Moving on
 * cancels whatever is still playing.
 */
function useAutoplay(
  card: StudyCard,
  mode: "front" | "back",
  occurrence: number,
  enabled: boolean,
) {
  const tts = useTts();
  const { voices } = useJapaneseVoices();
  const voiceRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    voiceRef.current = voices[0]?.voiceURI;
  }, [voices]);
  const text = mode === "front" ? card.spokenFront : card.spokenBack;
  const clip = mode === "front" ? card.frontAudioClipId : card.backAudioClipId;

  useEffect(() => {
    if (!enabled) return;
    const spoken = text.trim();
    if (!spoken) return;
    tts.speak(spoken, {
      rate: 1,
      lang: "ja-JP",
      voiceURI: voiceRef.current,
      synthesize: false,
      audioClipId: clip ?? null,
    });
  }, [tts, enabled, text, clip, mode, occurrence, card.id]);

  useEffect(() => {
    if (!enabled) tts.cancel();
  }, [tts, enabled]);

  useEffect(() => () => tts.cancel(), [tts, occurrence]);
}
