"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Suspense,
  use,
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { LookupBadge } from "@/components/lookup-badge";
import { SourceBadge } from "@/components/source-badge";
import { RateControl, SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { matchLocalSentence, type LocalAnalysis } from "@/lib/analyze/actions";
import { analyzeInput, saveSuggestedCards } from "@/lib/ai/actions";
import { INPUT_MODES, type InputMode } from "@/lib/analyze/input-mode";
import type { RecentLookup } from "@/lib/lookup/history";
import type { AnalyzeView, SaveActionState, SuggestionView } from "@/lib/ai/view";
import { canonicalizeGrammarPattern, normalizeLemma } from "@/lib/cards/dedupe";
import { openLookupCard, searchLookup, type LookupMatch } from "@/lib/lookup/actions";
import { isImeKey } from "@/lib/lookup/keys-guard";
import { isLookupQuery } from "@/lib/lookup/rank";
import { IPADIC_NOTICE_URL } from "@/lib/tokenize/dictionary";
import { loadTokenizer } from "@/lib/tokenize/load";

function subscribeToConnection(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function AnalyzePanel({
  initialInput = "",
  initialMode = "analyze",
  recentLookups,
  children,
}: {
  initialInput?: string;
  initialMode?: InputMode;
  recentLookups?: Promise<RecentLookup[]>;
  children?: ReactNode;
}) {
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );
  const [input, setInput] = useState(initialInput);
  const [mode, setMode] = useState(initialMode);
  const [dismissed, setDismissed] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [opening, setOpening] = useState(false);
  const [state, action, pending] = useActionState(analyzeInput, null);
  const [lookupResult, setLookupResult] = useState<{
    query: string;
    matches: LookupMatch[];
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [local, setLocal] = useState<LocalAnalysis | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [hideAi, setHideAi] = useState(false);
  const sawPending = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const modeInput = useRef<HTMLInputElement>(null);
  const view = !hideAi && state?.status === "ok" ? state.view : null;
  const canQuery = online && mode === "analyze";
  const lookupQuery = canQuery && isLookupQuery(input);
  const showLookup = lookupQuery && !dismissed;
  const busy = pending || preparing || opening;
  const visibleMatches =
    showLookup && lookupResult?.query === input ? lookupResult.matches : null;

  useEffect(() => {
    if (pending) {
      sawPending.current = true;
      return;
    }
    if (!sawPending.current) return;
    sawPending.current = false;
    setHideAi(false);
  }, [pending]);

  useEffect(() => {
    if (!showLookup) return;
    let ignore = false;
    const handle = window.setTimeout(() => {
      void searchLookup(input.trim())
        .then((found) => {
          if (ignore) return;
          setLookupResult({ query: input, matches: found });
          setActiveIndex(0);
        })
        .catch(() => {
          if (!ignore) {
            setLookupResult({ query: input, matches: [] });
            setLookupError("卡片沒有載入成功。");
          }
        });
    }, 200);
    return () => {
      ignore = true;
      window.clearTimeout(handle);
    };
  }, [input, showLookup, lookupAttempt]);

  function setSubmitMode(mode: "" | "full" | "misses") {
    if (modeInput.current) modeInput.current.value = mode;
  }

  function requestAi() {
    if (!canQuery || busy) return;
    setSubmitMode("full");
    setHideAi(true);
    formRef.current?.requestSubmit();
  }

  async function runLocal(text = input.trim()) {
    if (!online || busy || !text) return;
    setPreparing(true);
    setLocalError(null);
    setHideAi(true);
    try {
      const tokenizer = await loadTokenizer(window.location.search);
      const tokens = await tokenizer.tokenize(text);
      const result = await matchLocalSentence({ text, tokens });
      if (!result.ok) {
        setLocal(null);
        setLocalError(result.message);
        return;
      }
      setLocal(result.analysis);
    } catch {
      setLocal(null);
      setLocalError("斷詞沒有準備好。可以重試，或改把整句交給 AI。");
    } finally {
      setPreparing(false);
    }
  }

  function resetInput(text: string) {
    setInput(text);
    setDismissed(false);
    setLocal(null);
    setLocalError(null);
    setLookupError(null);
    setHideAi(true);
  }

  function replayLookup(text: string) {
    if (!online || busy) return;
    setMode("analyze");
    resetInput(text);
    if (!isLookupQuery(text)) {
      void runLocal(text);
      return;
    }
    setLookupResult(null);
    setLookupAttempt((attempt) => attempt + 1);
  }

  async function choose(match: LookupMatch) {
    if (!canQuery || busy) return;
    setOpening(true);
    setLookupError(null);
    try {
      const result = await openLookupCard(match.cardId);
      if (!result.ok) {
        setLookupError(result.message);
        return;
      }
      router.push(`/cards/${match.cardId}`);
    } catch {
      setLookupError("卡片沒有載入成功。");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8">
      <header>
        <h1 className="font-display text-4xl tracking-tight">今天想查什麼？</h1>
      </header>

      <form
        ref={formRef}
        action={action}
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          if (!canQuery || busy) {
            event.preventDefault();
            return;
          }
          const submitMode = modeInput.current?.value;
          if (submitMode !== "full" && submitMode !== "misses") {
            if (!lookupQuery) {
              event.preventDefault();
              void runLocal();
              return;
            }
            const match = visibleMatches?.[activeIndex];
            if (match || !visibleMatches) {
              event.preventDefault();
              if (match) void choose(match);
              return;
            }
            setSubmitMode("full");
          }
          setHideAi(true);
        }}
      >
        <input ref={modeInput} type="hidden" name="mode" defaultValue="" />
        <div role="group" aria-label="輸入模式" className="flex flex-wrap gap-2">
          {(Object.keys(INPUT_MODES) as InputMode[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={mode === option ? "default" : "outline"}
              className="rounded-full"
              aria-pressed={mode === option}
              disabled={busy}
              onClick={() => setMode(option)}
            >
              {INPUT_MODES[option]}
            </Button>
          ))}
        </div>
        {!online && (
          <p role="status" className="rounded-xl border bg-muted px-3 py-2 text-sm">
            目前離線，連線後才能查詢
          </p>
        )}
        <Label htmlFor="analyze-input" className="sr-only">
          日文
        </Label>
        <Textarea
          id="analyze-input"
          name="input"
          required
          rows={showLookup ? 2 : 4}
          value={input}
          maxLength={8000}
          disabled={busy}
          placeholder="貼上或輸入日文、中文…"
          aria-autocomplete={showLookup ? "list" : undefined}
          aria-controls={showLookup ? "lookup-matches" : undefined}
          aria-activedescendant={
            visibleMatches?.[activeIndex] ? `lookup-option-${activeIndex}` : undefined
          }
          onChange={(event) => {
            resetInput(event.target.value);
            setLookupResult(null);
          }}
          onKeyDown={(event) => {
            if (isImeKey(event) || !showLookup) return;
            if (event.key === "Escape") {
              event.preventDefault();
              setDismissed(true);
              return;
            }
            if (event.key === "Enter" && !event.shiftKey && lookupQuery) {
              event.preventDefault();
              if (visibleMatches === null) return;
              const match = visibleMatches[activeIndex];
              if (match) void choose(match);
              else if (activeIndex === visibleMatches.length) requestAi();
            }
            if (event.key === "ArrowDown" && lookupQuery) {
              event.preventDefault();
              setActiveIndex((current) =>
                Math.min(visibleMatches?.length ?? 0, current + 1),
              );
            }
            if (event.key === "ArrowUp" && lookupQuery) {
              event.preventDefault();
              setActiveIndex((current) => Math.max(0, current - 1));
            }
          }}
        />
        {showLookup ? (
          <div
            id="lookup-matches"
            role="listbox"
            aria-label="已有的卡片"
            className="rounded-2xl border"
          >
            {visibleMatches === null ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">尋找已有的卡片…</p>
            ) : null}
            {visibleMatches && visibleMatches.length === 0 ? (
              <p className="px-3 py-3 text-sm">沒有符合的單字</p>
            ) : null}
            {visibleMatches?.map((match, index) => (
              <button
                key={match.cardId}
                type="button"
                role="option"
                id={`lookup-option-${index}`}
                disabled={busy}
                aria-selected={index === activeIndex}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${
                  index === activeIndex ? "bg-muted" : ""
                }`}
                onClick={() => void choose(match)}
              >
                <span>
                  <span className="font-medium">{match.headline}</span>
                  {match.reading ? (
                    <span className="ml-2 text-sm text-muted-foreground">
                      {match.reading}
                    </span>
                  ) : null}
                  {match.meaning ? (
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {match.meaning}
                    </span>
                  ) : null}
                </span>
                <LookupBadge count={match.lookupCount} />
              </button>
            ))}
            <button
              type="button"
              className="w-full border-t px-3 py-3 text-left text-sm font-medium"
              disabled={pending}
              onClick={requestAi}
            >
              {pending
                ? "解析中…"
                : visibleMatches && visibleMatches.length > 0
                  ? `沒有想要的？用 AI 解析「${input.trim()}」`
                  : "用 AI 解析（會呼叫 AI，計入用量）"}
            </button>
          </div>
        ) : null}
        {mode !== "analyze" && (
          <p role="status" className="text-sm text-muted-foreground">
            這個模式會在之後的版本開放
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {mode === "analyze" && (
            <p className="text-sm text-muted-foreground">
              日文先比對自己的卡片，沒對到才問 AI
            </p>
          )}
          <Button
            type="submit"
            className="ml-auto h-11"
            disabled={
              !canQuery ||
              busy ||
              !input.trim() ||
              (lookupQuery && !visibleMatches && !dismissed)
            }
            onClick={() => setSubmitMode(dismissed && lookupQuery ? "full" : "")}
          >
            {preparing ? "斷詞中…" : "送出"}
          </Button>
        </div>
        {mode === "analyze" && local ? (
          <LocalSentence
            analysis={local}
            pending={pending}
            disabled={!canQuery || busy}
            onMode={setSubmitMode}
            onRetry={() => void runLocal()}
          />
        ) : null}
        {mode === "analyze" && localError ? (
          <div className="flex flex-col gap-3" role="alert">
            <p className="text-sm leading-6 text-destructive">{localError}</p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={!canQuery || busy}
                onClick={() => void runLocal()}
              >
                重試
              </Button>
              <Button
                type="submit"
                variant="outline"
                disabled={!canQuery || busy}
                onClick={() => setSubmitMode("full")}
              >
                整句交給 AI
              </Button>
            </div>
          </div>
        ) : null}
      </form>

      {lookupError ? (
        <p className="text-sm text-destructive" role="alert">
          {lookupError}
        </p>
      ) : null}

      {mode === "analyze" && !hideAi && state?.status === "error" ? (
        <p className="text-sm leading-6 text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}

      {mode === "analyze" && view ? (
        <AnalyzeResult
          key={view.sourceId}
          view={view}
          known={local ? knownFrom(local) : undefined}
        />
      ) : null}
      {children}
      {recentLookups && (
        <Suspense fallback={null}>
          <RecentLookups
            lookups={recentLookups}
            disabled={!online || busy}
            onReplay={replayLookup}
          />
        </Suspense>
      )}
      <a
        className="text-xs text-muted-foreground underline underline-offset-4"
        href={IPADIC_NOTICE_URL}
      >
        斷詞辭典 IPADIC（NAIST／ICOT 聲明）
      </a>
    </div>
  );
}

function RecentLookups({
  lookups,
  disabled,
  onReplay,
}: {
  lookups: Promise<RecentLookup[]>;
  disabled: boolean;
  onReplay: (text: string) => void;
}) {
  const recent = use(lookups);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recent-lookups" className="flex flex-col gap-2">
      <h2 id="recent-lookups" className="font-medium">
        最近查詢
      </h2>
      <ul className="divide-y rounded-xl border">
        {recent.map(({ id, text, label }) => (
          <li key={id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onReplay(text)}
              className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm enabled:hover:bg-muted disabled:opacity-60"
            >
              <span lang="ja" className="line-clamp-2 min-w-0 wrap-anywhere">
                {text}
              </span>
              <span className="shrink-0 rounded-full border px-2 text-xs text-muted-foreground">
                {label}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function knownFrom(analysis: LocalAnalysis): {
  lemmas: ReadonlySet<string>;
  patterns: ReadonlySet<string>;
} {
  return {
    lemmas: new Set(
      analysis.matches
        .filter((match) => match.kind === "vocab")
        .map((match) => normalizeLemma(match.headline)),
    ),
    patterns: new Set(
      analysis.matches
        .filter((match) => match.kind === "grammar")
        .map((match) => canonicalizeGrammarPattern(match.headline)),
    ),
  };
}

function LocalSentence({
  analysis,
  pending,
  disabled,
  onMode,
  onRetry,
}: {
  analysis: LocalAnalysis;
  pending: boolean;
  disabled: boolean;
  onMode: (mode: "full" | "misses") => void;
  onRetry: () => void;
}) {
  const misses = analysis.unmatched.length;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        本機斷詞完成 · 對到 {analysis.matches.length} 張卡片、{misses} 處還沒對到
      </p>
      {analysis.matches.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-primary">已對到（來自你的字庫）</h2>
          <ul className="flex flex-col gap-2">
            {analysis.matches.map((match) => (
              <li key={match.cardId}>
                <Link
                  href={`/cards/${match.cardId}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 hover:bg-muted"
                >
                  <div>
                    <p className="text-lg">{match.headline}</p>
                    <p className="text-sm text-muted-foreground">
                      {match.reading ? `${match.reading} · ` : ""}
                      {match.meaningZh ?? ""}
                      {match.kind === "grammar" ? "（文法）" : ""}
                    </p>
                  </div>
                  <span className="flex items-center gap-2">
                    <SourceBadge source="card" />
                    <LookupBadge count={match.lookupCount} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {misses > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-primary">還沒對到</h2>
          <ul className="flex flex-col gap-2">
            {analysis.unmatched.map((span) => (
              <li
                key={`${span.tokenIndex}-${span.surface}`}
                className="rounded-2xl border px-4 py-3"
              >
                <p className="text-lg">{span.surface}</p>
                <p className="text-sm text-muted-foreground">{span.partOfSpeech}</p>
              </li>
            ))}
          </ul>
          <Button
            type="submit"
            className="h-11"
            disabled={disabled}
            onClick={() => onMode("misses")}
          >
            {pending ? "解析中…" : `用 AI 解析沒對到的 ${misses} 處`}
          </Button>
        </section>
      ) : null}
      <input
        type="hidden"
        name="misses"
        value={JSON.stringify(analysis.unmatched.map((span) => span.surface))}
      />
      <input type="hidden" name="skip" value={JSON.stringify(analysis.skip)} />
      <Button
        type="submit"
        variant="link"
        disabled={disabled}
        onClick={() => onMode("full")}
      >
        整句交給 AI
      </Button>
      <Button type="button" variant="ghost" disabled={disabled} onClick={onRetry}>
        重新斷詞
      </Button>
      <p className="text-xs leading-5 text-muted-foreground">
        「卡片」來自字庫。「查 N」是查詢次數。對到的字已各記一次。
      </p>
    </div>
  );
}

function AnalyzeResult({
  view,
  known,
}: {
  view: AnalyzeView;
  known?: { lemmas: ReadonlySet<string>; patterns: ReadonlySet<string> };
}) {
  const words = view.words.filter(
    (word) => !known?.lemmas.has(normalizeLemma(word.baseForm)),
  );
  const grammarPoints = view.grammarPoints.filter(
    (point) => !known?.patterns.has(canonicalizeGrammarPattern(point.pattern)),
  );
  const suggestions = view.suggestions.filter((suggestion) => {
    if (!known) return true;
    if (suggestion.type === "grammar") {
      return !known.patterns.has(canonicalizeGrammarPattern(suggestion.headline));
    }
    if (suggestion.type === "vocab") {
      return !known.lemmas.has(normalizeLemma(suggestion.headline));
    }
    return true;
  });
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-primary">總結</h2>
        <p className="text-sm leading-6">{view.summaryZh}</p>
      </section>

      {words.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">用字</h2>
          <ul className="flex flex-col gap-3">
            {words.map((word) => (
              <li
                key={`${word.surface}-${word.reading}`}
                className="rounded-2xl border px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-lg">
                    {word.surface}
                    <span className="ml-2 text-sm text-muted-foreground">
                      {word.reading}
                    </span>
                  </p>
                  <span className="flex items-center gap-2">
                    {known ? <SourceBadge source="ai" /> : null}
                    <LookupBadge count={word.lookupCount} />
                  </span>
                </div>
                <p className="mt-1 text-sm leading-6">
                  {word.partOfSpeech}・{word.meaningZh}
                </p>
                {word.baseForm !== word.surface || word.inflection ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    基本形 {word.baseForm}
                    {word.inflection ? `・${word.inflection}` : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {grammarPoints.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">文法</h2>
          <ul className="flex flex-col gap-3">
            {grammarPoints.map((point) => (
              <li
                key={`${point.surface}-${point.pattern}`}
                className="rounded-2xl border px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-lg">{point.pattern}</p>
                  {known ? <SourceBadge source="ai" /> : null}
                </div>
                {point.surface !== point.pattern ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    文中是「{point.surface}」
                  </p>
                ) : null}
                <p className="mt-1 text-sm leading-6">{point.meaningZh}</p>
                {point.noteZh ? (
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {point.noteZh}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.corrections.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">訂正</h2>
          <ul className="flex flex-col gap-3">
            {view.corrections.map((correction) => (
              <li
                key={`${correction.original}-${correction.corrected}`}
                className="rounded-2xl border px-4 py-3 text-sm leading-6"
              >
                <p>
                  <span className="text-muted-foreground">原文 </span>
                  {correction.original}
                </p>
                <p>
                  <span className="text-muted-foreground">改成 </span>
                  {correction.corrected}
                </p>
                <p className="mt-1 text-muted-foreground">{correction.reasonZh}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view.register ? (
        <section className="rounded-2xl border px-4 py-3">
          <h2 className="text-sm font-medium text-primary">語體</h2>
          <p className="mt-1 text-sm leading-6">
            {view.register.label}
            {view.register.noteZh ? `・${view.register.noteZh}` : ""}
          </p>
        </section>
      ) : null}

      {suggestions.length > 0 ? (
        <SuggestionList view={{ ...view, suggestions }} marked={Boolean(known)} />
      ) : null}
    </div>
  );
}

function SuggestionList({
  view,
  marked = false,
}: {
  view: AnalyzeView;
  marked?: boolean;
}) {
  const [rate, setRate] = useState(1);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [saveState, saveAction, pending] = useActionState(saveSuggestedCards, null);
  const [seenSave, setSeenSave] = useState<SaveActionState>(null);
  if (saveState !== seenSave) {
    setSeenSave(saveState);
    if (saveState?.status === "saved") setChecked(new Set());
  }

  const saved = new Set(
    view.suggestions.filter((item) => item.saved).map((item) => item.index),
  );
  if (saveState?.status === "saved") {
    for (const index of saveState.handledIndexes) saved.add(index);
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium text-primary">建議卡片</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          勾選要留下的卡片。已收藏的預設不勾，也不會再存一次。
        </p>
      </div>
      <RateControl value={rate} onChange={setRate} />
      <form action={saveAction} className="flex flex-col gap-3">
        <input type="hidden" name="sourceId" value={view.sourceId} />
        <ul className="flex flex-col gap-3">
          {view.suggestions.map((suggestion) => (
            <SuggestionRow
              key={suggestion.index}
              suggestion={suggestion}
              rate={rate}
              saved={saved.has(suggestion.index)}
              checked={checked.has(suggestion.index)}
              marked={marked}
              onCheckedChange={(next) => {
                setChecked((current) => {
                  const copy = new Set(current);
                  if (next) copy.add(suggestion.index);
                  else copy.delete(suggestion.index);
                  return copy;
                });
              }}
            />
          ))}
        </ul>
        {saveState?.status === "error" ? (
          <p className="text-sm leading-6 text-destructive" role="alert">
            {saveState.message}
          </p>
        ) : null}
        {saveState?.status === "saved" ? (
          <p className="text-sm leading-6" role="status">
            {saveState.saved > 0
              ? `已儲存 ${saveState.saved} 張。`
              : "這些卡片都已經收藏了。"}
          </p>
        ) : null}
        <Button type="submit" className="h-11" disabled={pending || checked.size === 0}>
          {pending ? "儲存中…" : "儲存勾選的卡片"}
        </Button>
      </form>
    </section>
  );
}

function SuggestionRow({
  suggestion,
  rate,
  saved,
  checked,
  marked = false,
  onCheckedChange,
}: {
  suggestion: SuggestionView;
  rate: number;
  saved: boolean;
  checked: boolean;
  marked?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const label = saved ? `已收藏：${suggestion.headline}` : `收藏：${suggestion.headline}`;
  return (
    <li className="rounded-2xl border px-4 py-3">
      <div className="flex items-start gap-3">
        <label className="mt-1 flex items-center">
          <input
            type="checkbox"
            className="size-4"
            name={saved ? undefined : "index"}
            value={suggestion.index}
            checked={saved ? false : checked}
            disabled={saved}
            aria-label={label}
            onChange={(event) => onCheckedChange(event.target.checked)}
          />
        </label>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-medium text-primary">
            <span>
              {suggestion.typeLabel}
              {saved ? "・已收藏" : ""}
            </span>
            {marked && !saved ? <SourceBadge source="ai" /> : null}
          </p>
          <p className="mt-1 text-lg leading-snug break-words">{suggestion.headline}</p>
          {suggestion.reading ? (
            <p className="text-sm text-muted-foreground">{suggestion.reading}</p>
          ) : null}
          <p className="mt-1 text-sm leading-6">{suggestion.meaningZh}</p>
          {suggestion.notes ? (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {suggestion.notes}
            </p>
          ) : null}
        </div>
        <SpeakButton text={suggestion.spoken} rate={rate} />
      </div>
    </li>
  );
}
