"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startTransition,
  Suspense,
  use,
  useActionState,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { SentenceTranslation } from "@/components/analyze/sentence-translation";
import { isTranslatableSentence } from "@/lib/analyze/sentence";
import {
  InputCardTags,
  InputTagProvider,
  useInputTagRow,
} from "@/components/analyze/input-card-tags";
import { DictionaryRow } from "@/components/analyze/dictionary-row";
import { ManualCardRow } from "@/components/analyze/manual-card-row";
import { AnalysisCardRow } from "@/components/analyze/analysis-card-row";
import { RateControl } from "@/components/tts/speak-button";
import { TranslateLoading, TranslateResult } from "@/components/analyze/translate-result";
import { LookupBadge } from "@/components/lookup-badge";
import { SourceBadge } from "@/components/source-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  lookupUnmatchedSpans,
  matchLocalSentence,
  type LocalAnalysis,
} from "@/lib/analyze/actions";
import { analyzeInput, readStoredAnalysis, translateToJapanese } from "@/lib/ai/actions";
import {
  INPUT_MODES,
  looksLikeChinese,
  MAX_TRANSLATE_INPUT,
  type InputMode,
} from "@/lib/analyze/input-mode";
import type { RecentLookup } from "@/lib/lookup/history";
import type { AnalyzeView } from "@/lib/ai/view";
import { cardHrefFromHome } from "@/lib/cards/back-link";
import { canonicalizeGrammarPattern, normalizeLemma } from "@/lib/cards/dedupe";
import {
  openLookupCard,
  lookupDictionary,
  searchLookup,
  type LookupMatch,
  type LookupResult,
} from "@/lib/lookup/actions";
import { dictionaryBaseForm } from "@/lib/dictionary/lookup";
import { normalizeJapaneseInput } from "@/lib/kanji/japanese";
import { matchLookupForms } from "@/lib/lookup/index";
import { isImeKey } from "@/lib/lookup/keys-guard";
import { isLookupQuery } from "@/lib/lookup/rank";
import { IPADIC_NOTICE_URL } from "@/lib/tokenize/dictionary";
import { LookupPatchContext, useLookupIndex } from "@/lib/lookup/use-lookup-index";
import type { Tokenizer } from "@/lib/tokenize/types";
import { loadTokenizer } from "@/lib/tokenize/load";
import { formatAppDateTime } from "@/lib/time";

function subscribeToConnection(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function KanjiConversionHint({ query }: { query?: string }) {
  if (!query) return null;
  return (
    <span className="block">
      已換成日文漢字：<span lang="ja">{query}</span>
    </span>
  );
}

export function AnalyzePanel({
  userId = null,
  initialInput = "",
  initialMode = "analyze",
  fromSelection = false,
  recentLookups,
  children,
}: {
  userId?: string | null;
  initialInput?: string;
  initialMode?: InputMode;
  /** Text selected in another Android app: a new lookup, not a replay. */
  fromSelection?: boolean;
  recentLookups?: Promise<RecentLookup[]>;
  children?: ReactNode;
}) {
  const router = useRouter();
  const index = useLookupIndex(userId);
  const tokenizer = useRef<Promise<Tokenizer> | null>(null);
  const pasted = useRef(false);
  const pastedInput = useRef<string | null>(null);
  const preloadTokenizer = () => {
    tokenizer.current ??= loadTokenizer(window.location.search).catch((error) => {
      tokenizer.current = null;
      throw error;
    });
    void tokenizer.current.catch(() => {});
    return tokenizer.current;
  };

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
  const [translation, translateAction, translating] = useActionState(
    translateToJapanese,
    null,
  );
  const [hideTranslation, setHideTranslation] = useState(false);
  const [autoSwitched, setAutoSwitched] = useState(false);
  const [analyzeChosen, setAnalyzeChosen] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    query: string;
    result: LookupResult;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [sentenceText, setSentenceText] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalAnalysis | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [hideAi, setHideAi] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [readingStored, setReadingStored] = useState(false);
  const [stored, setStored] =
    useState<Awaited<ReturnType<typeof readStoredAnalysis>>>(null);
  const sawPending = useRef(false);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const modeInput = useRef<HTMLInputElement>(null);
  const view = stored?.view ?? (!hideAi && state?.status === "ok" ? state.view : null);
  const canQuery = online && mode === "analyze";
  const chinese = looksLikeChinese(input);
  const lookupQuery = canQuery && !chinese && isLookupQuery(input);
  const tooLongToTranslate =
    mode === "ja" && [...input.trim()].length > MAX_TRANSLATE_INPUT;
  const visibleTranslation = !hideTranslation && !translating ? translation : null;
  const showLookup = lookupQuery && !dismissed;
  const showDropdown = showLookup && !pending && (!view || Boolean(stored));
  const busy = pending || preparing || opening || translating || readingStored;
  const visibleLookup = showLookup && lookupResult?.query === input ? lookupResult : null;
  const visibleMatches = visibleLookup?.result.matches ?? null;
  const noLookupHits =
    visibleLookup !== null &&
    !visibleLookup.result.dictionary.length &&
    !visibleLookup.result.matches.length &&
    !lookupError;

  useEffect(() => {
    if (pending) {
      sawPending.current = true;
      return;
    }
    if (!sawPending.current) return;
    sawPending.current = false;
    setHideAi(false);
  }, [pending]);

  const preload = useEffectEvent(preloadTokenizer);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(() => void preload(), { timeout: 2000 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(() => void preload(), 2000);
    return () => window.clearTimeout(handle);
  }, []);

  const getLocalMatch = useEffectEvent(() => index.getMatch());
  const getBase = useEffectEvent(async (query: string) => {
    if (!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(query)) return null;
    return preloadTokenizer()
      .then((t) => t.tokenize(query))
      .then((tokens) => dictionaryBaseForm(query, tokens))
      .catch(() => null);
  });

  useEffect(() => {
    if (!showLookup) return;
    let ignore = false;
    let handle: number | undefined;
    const query = input.trim();
    const converted = normalizeJapaneseInput(query);
    const immediate = pastedInput.current === input;
    pastedInput.current = null;
    const match = getLocalMatch();
    const publish = (result: LookupResult) => {
      if (ignore) return;
      setLookupResult({ query: input, result });
      setActiveIndex(0);
    };
    const fail = () => {
      if (ignore) return;
      publish({ matches: [], dictionary: [] });
      setLookupError("卡片沒有載入成功。");
    };
    const schedule = (lookup: () => Promise<void>) => {
      if (ignore) return;
      if (immediate) void lookup().catch(fail);
      else handle = window.setTimeout(() => void lookup().catch(fail), 150);
    };
    const localMatches = match ? matchLookupForms(match, query, converted) : null;
    if (localMatches?.matches.length) {
      publish({ ...localMatches, dictionary: [] });
    } else if (match) {
      // Start the debounce at the input event, even if the tokenizer is cold.
      const localBase = getBase(converted).then((base) => {
        const matches = base ? match(base) : [];
        if (matches.length) {
          publish({
            matches,
            dictionary: [],
            convertedQuery: converted !== query ? converted : undefined,
          });
        }
        return { base, matches };
      });
      schedule(async () => {
        const { base, matches } = await localBase;
        if (ignore || matches.length) return;
        publish(await lookupDictionary(query, base));
      });
    } else {
      schedule(async () => {
        const base = await getBase(converted);
        if (ignore) return;
        publish(await (base ? searchLookup(query, base) : searchLookup(query)));
      });
    }
    return () => {
      ignore = true;
      window.clearTimeout(handle);
    };
  }, [input, showLookup, lookupAttempt, index.refreshVersion]);

  function setSubmitMode(mode: "" | "full" | "misses") {
    if (modeInput.current) modeInput.current.value = mode;
  }

  function requestAi() {
    if (!canQuery || busy) return;
    setSubmitMode("full");
    setHideAi(true);
    formRef.current?.requestSubmit();
  }

  async function runLocal(original = input.trim(), replay = false) {
    if (!online || busy || !original) return;
    const text = normalizeJapaneseInput(original);
    setPreparing(true);
    setReplaying(replay);
    if (!replay) setStored(null);
    setLocalError(null);
    setHideAi(true);
    try {
      const tokenizer = await loadTokenizer(window.location.search);
      const tokens = await tokenizer.tokenize(text);
      const result = await matchLocalSentence({ text: original, tokens, replay });
      if (!result.ok) {
        setLocal(null);
        setLocalError(result.message);
        return;
      }
      setLocal(result.analysis);
      if (
        isTranslatableSentence(original, tokens) &&
        (replay || !/[\r\n\u2028\u2029]/u.test(input))
      )
        setSentenceText(text);
    } catch {
      setLocal(null);
      setLocalError("斷詞沒有準備好。可以重試，或改把整句交給 AI。");
    } finally {
      setPreparing(false);
    }
  }

  const startInitialLookup = useEffectEvent((text: string) => {
    if (fromSelection) {
      // Reloading or coming back is a replay, so it is not counted again.
      const url = new URL(window.location.href);
      url.searchParams.delete("from");
      // Passing null, not history.state, is what makes the Next.js router adopt the URL.
      window.history.replaceState(null, "", url);
    }
    void openLookup(text, !fromSelection);
  });

  useEffect(() => {
    const text = initialInput.trim();
    if (initialMode !== "analyze" || !text || looksLikeChinese(text)) return;
    const handle = window.setTimeout(() => startInitialLookup(text), 0);
    return () => window.clearTimeout(handle);
  }, [initialInput, initialMode]);

  function resetInput(text: string) {
    setInput(text);
    setSentenceText(null);
    setStored(null);
    setReplaying(false);
    if (!text) setAnalyzeChosen(false);
    setHideTranslation(true);
    setAutoSwitched(false);
    setDismissed(false);
    setLocal(null);
    setLocalError(null);
    setLookupError(null);
    setHideAi(true);
  }

  async function openLookup(text: string, replay: boolean) {
    if (!online || busy) return;
    setMode("analyze");
    resetInput(text);
    if (looksLikeChinese(text)) return;
    setReplaying(replay);
    setReadingStored(true);
    try {
      if (isLookupQuery(text)) {
        setLookupResult(null);
        setLookupAttempt((attempt) => attempt + 1);
      } else {
        await runLocal(text, replay);
      }
      setStored((await readStoredAnalysis(text)) ?? null);
    } catch {
      setStored(null);
    } finally {
      setReadingStored(false);
    }
  }

  function submitTranslation() {
    const data = new FormData();
    data.set("input", input);
    setHideTranslation(false);
    startTransition(() => translateAction(data));
  }

  function revertToAnalyze() {
    if (!online) return;
    const data = new FormData();
    data.set("input", input);
    data.set("mode", "full");
    setMode("analyze");
    setAnalyzeChosen(true);
    setAutoSwitched(false);
    setHideAi(true);
    setStored(null);
    startTransition(() => action(data));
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
      index.patch(result.patch);
      router.push(cardHrefFromHome(match.cardId));
    } catch {
      setLookupError("卡片沒有載入成功。");
    } finally {
      setOpening(false);
    }
  }

  const content = (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8">
      <header>
        <h1 className="font-display text-4xl tracking-tight">今天想查什麼？</h1>
      </header>

      <div className="flex flex-col gap-3">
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
              onClick={() => {
                setMode(option);
                setAutoSwitched(false);
                if (option === "analyze") setAnalyzeChosen(true);
              }}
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
        {mode === "ja" && autoSwitched ? (
          <p className="text-sm text-muted-foreground">
            <span>看起來是中文，已改用『日文怎麼說』</span>{" "}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 underline"
              onClick={revertToAnalyze}
              disabled={!online}
            >
              改回解析日文
            </Button>
          </p>
        ) : null}
        <Label htmlFor="analyze-input" className="sr-only">
          {mode === "ja" ? "輸入中文" : "日文"}
        </Label>
        <Textarea
          id="analyze-input"
          lang={mode === "ja" || chinese ? "zh-Hant" : "ja"}
          form={formId}
          name="input"
          required
          rows={lookupQuery || mode === "ja" ? 2 : 4}
          value={input}
          maxLength={8000}
          disabled={busy}
          placeholder={
            mode === "ja" ? "輸入中文：一個詞、一句話或一小段" : "貼上或輸入日文、中文…"
          }
          aria-autocomplete={showDropdown && visibleMatches?.length ? "list" : undefined}
          aria-controls={
            showDropdown && visibleMatches?.length ? "lookup-matches" : undefined
          }
          aria-activedescendant={
            showDropdown && visibleMatches?.[activeIndex]
              ? `lookup-option-${activeIndex}`
              : undefined
          }
          onFocus={() => void preloadTokenizer()}
          onPaste={() => {
            pasted.current = true;
            window.setTimeout(() => {
              pasted.current = false;
            }, 0);
          }}
          onChange={(event) => {
            pastedInput.current =
              pasted.current ||
              (event.nativeEvent as InputEvent).inputType === "insertFromPaste"
                ? event.target.value
                : null;
            pasted.current = false;
            resetInput(event.target.value);
            setLookupResult(null);
          }}
          onKeyDown={(event) => {
            if (isImeKey(event) || !showDropdown || busy) return;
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
        {mode === "analyze" && pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            解析中…
          </p>
        ) : null}
        {showDropdown ? (
          <div className="overflow-hidden rounded-2xl border">
            {!visibleLookup ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">尋找已有的卡片…</p>
            ) : null}
            {visibleLookup?.result.dictionary.length ? (
              <>
                <p className="border-b bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                  沒有符合的卡片 · 字典 JMdict
                  {visibleLookup.result.dictionaryQuery &&
                  visibleLookup.result.dictionaryQuery !==
                    (visibleLookup.result.convertedQuery ?? input.trim())
                    ? "（已轉成辭書形）"
                    : ""}
                  <KanjiConversionHint query={visibleLookup.result.convertedQuery} />
                </p>
                {visibleLookup.result.dictionary.map((entry) => (
                  <DictionaryRow
                    key={entry.id}
                    entry={entry}
                    query={
                      entry.query ?? visibleLookup.result.dictionaryQuery ?? input.trim()
                    }
                  />
                ))}
              </>
            ) : null}
            {noLookupHits ? (
              <>
                <p className="bg-muted px-3 py-3 text-sm">沒有符合的卡片，字典也查不到</p>
                <ManualCardRow
                  key={input.trim()}
                  word={input}
                  disabled={busy}
                  onRequestAi={requestAi}
                />
              </>
            ) : null}
            {visibleMatches?.length ? (
              <>
                <p className="border-b bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                  已有的卡片
                  <KanjiConversionHint query={visibleLookup?.result.convertedQuery} />
                </p>
                <div id="lookup-matches" role="listbox" aria-label="已有的卡片">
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
                        <span lang="ja" className="font-medium">
                          {match.headline}
                        </span>
                        {match.reading ? (
                          <span lang="ja" className="ml-2 text-sm text-muted-foreground">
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
                </div>
              </>
            ) : null}
            {visibleLookup && !noLookupHits && !stored ? (
              <button
                type="button"
                className="w-full border-t px-3 py-3 text-left text-sm font-medium"
                disabled={busy}
                onClick={requestAi}
              >
                {visibleMatches?.length ? (
                  <>
                    沒有想要的？用 AI 解析「<span lang="ja">{input.trim()}</span>」
                  </>
                ) : (
                  "用 AI 解析（會呼叫 AI，計入用量）"
                )}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <form
        id={formId}
        ref={formRef}
        action={action}
        className={showLookup ? "hidden" : "flex flex-col gap-3"}
        onSubmit={(event) => {
          if (!online || busy || mode === "chat" || !input.trim()) {
            event.preventDefault();
            return;
          }
          const shouldSwitch = mode === "analyze" && chinese && !analyzeChosen;
          if (mode === "ja" || shouldSwitch) {
            event.preventDefault();
            if (shouldSwitch) {
              setMode("ja");
              setAutoSwitched(true);
            }
            if ([...input.trim()].length <= MAX_TRANSLATE_INPUT) submitTranslation();
            return;
          }
          if (chinese) {
            setSubmitMode("full");
            setHideAi(true);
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
          setStored(null);
        }}
      >
        <input ref={modeInput} type="hidden" name="mode" defaultValue="" />
        {mode === "chat" && (
          <p role="status" className="text-sm text-muted-foreground">
            這個模式會在之後的版本開放
          </p>
        )}
        {!showLookup ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {mode === "analyze" && (
              <p className="text-sm text-muted-foreground">
                日文先比對自己的卡片，沒對到才問 AI
              </p>
            )}
            {mode === "ja" && (
              <p className="text-sm text-muted-foreground">最多 500 字</p>
            )}
            <Button
              type="submit"
              className="ml-auto h-11"
              disabled={
                !online || mode === "chat" || busy || !input.trim() || tooLongToTranslate
              }
              onClick={() => setSubmitMode(dismissed && lookupQuery ? "full" : "")}
            >
              {mode === "ja"
                ? translating
                  ? "翻譯中…"
                  : "翻成日文"
                : preparing
                  ? "斷詞中…"
                  : "送出"}
            </Button>
          </div>
        ) : null}
        {tooLongToTranslate ? (
          <p role="alert" className="text-sm text-destructive">
            一次最多 500 個字。
          </p>
        ) : null}
        {mode === "analyze" && localError ? (
          <div className="flex flex-col gap-3" role="alert">
            <p className="text-sm leading-6 text-destructive">{localError}</p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={!canQuery || busy}
                onClick={() => void runLocal(input.trim(), replaying)}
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
      {sentenceText !== null && (
        <SentenceTranslation
          key={sentenceText}
          text={sentenceText}
          visible={canQuery && local !== null}
          translationZh={view?.partial ? "" : (view?.translationZh ?? "")}
          aiPending={pending}
          aiDisabled={!canQuery || busy}
          formId={formId}
          onFullAnalysis={() => setSubmitMode("full")}
        />
      )}
      {mode === "analyze" && local ? (
        <LocalSentence
          analysis={local}
          formId={formId}
          pending={pending}
          disabled={!canQuery || busy}
          onMode={setSubmitMode}
          onRetry={() => void runLocal(input.trim(), replaying)}
          showAiActions={!stored}
        />
      ) : null}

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

      {mode === "analyze" && readingStored ? (
        <p role="status" className="text-sm text-muted-foreground">
          正在讀取上次的解析…
        </p>
      ) : null}
      {mode === "analyze" && stored ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            上次 AI 解析・{formatAppDateTime(stored.createdAt)}
          </p>
          <Button
            type="submit"
            form={formId}
            variant="outline"
            disabled={!canQuery || busy}
            onClick={() => setSubmitMode("full")}
          >
            重新 AI 解析
          </Button>
        </div>
      ) : null}
      {mode === "analyze" && view ? (
        <AnalyzeResult
          key={view.sourceId}
          view={view}
          known={local && view.partial ? knownFrom(local) : undefined}
        />
      ) : null}
      {mode === "ja" && translating ? <TranslateLoading /> : null}
      {mode === "ja" && visibleTranslation?.status === "error" ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 px-4 py-3">
          <p className="text-sm text-destructive" role="alert">
            {visibleTranslation.message}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={!online || busy}
            onClick={submitTranslation}
          >
            重試
          </Button>
        </div>
      ) : null}
      {mode === "ja" && visibleTranslation?.status === "ok" ? (
        <TranslateResult
          key={visibleTranslation.view.sourceId}
          view={visibleTranslation.view}
        />
      ) : null}
      {children}
      {recentLookups && (
        <Suspense fallback={null}>
          <RecentLookups
            lookups={recentLookups}
            disabled={!online || busy}
            onReplay={(text) => void openLookup(text, true)}
          />
        </Suspense>
      )}
      <footer className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <a className="underline underline-offset-4" href={IPADIC_NOTICE_URL}>
          斷詞辭典 IPADIC（NAIST／ICOT 聲明）
        </a>
        <a
          className="underline underline-offset-4"
          href="https://www.edrdg.org/edrdg/license.html"
        >
          辭典 JMdict（EDRDG，CC BY-SA 4.0）
        </a>
      </footer>
    </div>
  );
  return (
    <LookupPatchContext.Provider value={index.patch}>
      <InputTagProvider
        enabled={mode === "analyze"}
        cardIds={[
          ...(view ? [...view.words, ...view.grammarPoints, ...view.suggestions] : []),
          ...(local?.matches ?? []),
        ].flatMap(({ cardId }) => (cardId ? [cardId] : []))}
      >
        {content}
      </InputTagProvider>
    </LookupPatchContext.Provider>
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
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="recent-lookups" className="font-medium">
          最近查詢
        </h2>
        <div className="flex flex-wrap justify-end gap-x-3 gap-y-1">
          <Link href="/review?looked=1" className="text-sm underline underline-offset-4">
            複習查過的卡
          </Link>
          <Link href="/history" className="text-sm underline underline-offset-4">
            看全部
          </Link>
        </div>
      </div>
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
  formId,
  pending,
  disabled,
  onMode,
  onRetry,
  showAiActions,
}: {
  analysis: LocalAnalysis;
  formId: string;
  pending: boolean;
  disabled: boolean;
  onMode: (mode: "full" | "misses") => void;
  onRetry: () => void;
  showAiActions: boolean;
}) {
  const headingId = useId();
  const [dictionary, setDictionary] = useState<{
    analysis: LocalAnalysis;
    result: Awaited<ReturnType<typeof lookupUnmatchedSpans>>;
  } | null>(null);
  useEffect(() => {
    if (!analysis.unmatched.length) return;
    let ignore = false;
    const spans = analysis.unmatched.map(
      ({ lemma, surface, reading, originalSurface }) => ({
        lemma,
        surface,
        reading,
        ...(originalSurface && { originalSurface }),
      }),
    );
    void lookupUnmatchedSpans(spans)
      .catch(() => ({ ok: false as const }))
      .then((result) => {
        if (!ignore) setDictionary({ analysis, result });
      });
    return () => {
      ignore = true;
    };
  }, [analysis]);

  const result = dictionary?.analysis === analysis ? dictionary.result : null;
  const lookingUp = analysis.unmatched.length > 0 && result === null;
  const hits = result?.ok ? result.hits : [];
  const dictionaryRows = analysis.unmatched.flatMap((span, index) => {
    const entry = hits[index];
    return entry ? [{ span, entry }] : [];
  });
  const misses = analysis.unmatched.filter((_, index) => !hits[index]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        本機斷詞完成 · 對到 {analysis.matches.length} 張卡片、
        {result?.ok ? `字典查到 ${dictionaryRows.length} 個、` : null}
        {misses.length} 處還沒對到
      </p>
      {analysis.matches.length > 0 ? (
        <section aria-labelledby={`${headingId}-matched`} className="flex flex-col gap-2">
          <h2 id={`${headingId}-matched`} className="text-sm font-medium text-primary">
            已對到（來自你的字庫）
          </h2>
          <ul className="flex flex-col gap-2">
            {analysis.matches.map((match) => (
              <LocalMatchedCard key={match.cardId} match={match} />
            ))}
          </ul>
        </section>
      ) : null}
      {dictionaryRows.length > 0 ? (
        <section
          aria-labelledby={`${headingId}-hits`}
          className="flex min-w-0 flex-col gap-2"
        >
          <h2 id={`${headingId}-hits`} className="text-sm font-medium text-primary">
            還沒對到 · 字典查到
          </h2>
          <div className="overflow-hidden rounded-2xl border">
            {dictionaryRows.map(({ span, entry }) => (
              <DictionaryRow
                key={span.tokenIndex}
                entry={entry}
                query={entry.query ?? span.lemma}
                preferredReading={entry.reading}
              />
            ))}
          </div>
        </section>
      ) : null}
      {misses.length > 0 ? (
        <section aria-labelledby={`${headingId}-misses`} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <h2 id={`${headingId}-misses`} className="text-sm font-medium text-primary">
              {result?.ok ? "還沒對到 · 字典也查不到" : "還沒對到"}
            </h2>
            {lookingUp ? (
              <span role="status" className="text-sm text-muted-foreground">
                查字典中…
              </span>
            ) : result?.ok === false ? (
              <span role="status" className="text-sm text-destructive">
                字典沒有回應
              </span>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2">
            {misses.map((span) => (
              <li
                key={`${span.tokenIndex}-${span.surface}`}
                className="rounded-2xl border px-4 py-3"
              >
                <p lang="ja" className="text-lg break-words">
                  {span.surface}
                </p>
                <p lang="ja" className="text-sm text-muted-foreground">
                  {span.partOfSpeech}
                </p>
              </li>
            ))}
          </ul>
          {showAiActions && (
            <Button
              type="submit"
              form={formId}
              className="h-11 self-start"
              disabled={disabled || lookingUp}
              onClick={() => onMode("misses")}
            >
              {pending ? "解析中…" : `用 AI 解析沒對到的 ${misses.length} 處`}
            </Button>
          )}
        </section>
      ) : null}
      <input
        type="hidden"
        form={formId}
        name="misses"
        value={JSON.stringify(lookingUp ? [] : misses.map((span) => span.surface))}
      />
      <input
        type="hidden"
        form={formId}
        name="skip"
        value={JSON.stringify(analysis.skip)}
      />
      {showAiActions && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            form={formId}
            variant="link"
            disabled={disabled}
            onClick={() => onMode("full")}
          >
            整句交給 AI
          </Button>
          <Button type="button" variant="ghost" disabled={disabled} onClick={onRetry}>
            重新斷詞
          </Button>
        </div>
      )}
    </div>
  );
}

function LocalMatchedCard({ match }: { match: LocalAnalysis["matches"][number] }) {
  const { row } = useInputTagRow();
  return (
    <li className="rounded-2xl border">
      <Link
        href={cardHrefFromHome(match.cardId)}
        className="flex items-start justify-between gap-3 rounded-2xl px-4 py-3 hover:bg-muted"
      >
        <div>
          <p lang="ja" className="text-lg">
            {match.headline}
          </p>
          <p className="text-sm text-muted-foreground">
            {match.reading ? (
              <>
                <span lang="ja">{match.reading}</span> ·{" "}
              </>
            ) : null}
            {match.meaningZh ?? ""}
            {match.kind === "grammar" ? "（文法）" : ""}
          </p>
        </div>
        <span className="flex items-center gap-2">
          <SourceBadge source="card" />
          <LookupBadge count={match.lookupCount} />
        </span>
      </Link>
      <div className="px-4 pb-2">
        <InputCardTags row={row} cardId={match.cardId} title={match.headline} />
      </div>
    </li>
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
    (word) =>
      !(view.partial && word.cardId) && !known?.lemmas.has(normalizeLemma(word.baseForm)),
  );
  const grammarPoints = view.grammarPoints.filter(
    (point) =>
      !(view.partial && point.cardId) &&
      !known?.patterns.has(canonicalizeGrammarPattern(point.pattern)),
  );
  const [rate, setRate] = useState(1);
  const sentences = view.suggestions
    .filter((suggestion) => suggestion.type === "sentence")
    .slice(0, 2);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <RateControl value={rate} onChange={setRate} />
      {view.summaryZh ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-primary">總結</h2>
          <p className="text-sm leading-6 wrap-anywhere">{view.summaryZh}</p>
        </section>
      ) : null}

      {words.length > 0 || grammarPoints.length > 0 ? (
        <div className="grid min-w-0 gap-4 @container">
          <div
            className={`grid min-w-0 gap-4 ${words.length > 0 && grammarPoints.length > 0 ? "@min-[500px]:grid-cols-2" : ""}`}
          >
            {words.length > 0 ? (
              <section className="flex min-w-0 flex-col gap-3">
                <h2 className="text-sm font-medium text-primary">用字</h2>
                <ul className="flex flex-col gap-3">
                  {words.map((word) => (
                    <AnalysisCardRow
                      key={word.index}
                      sourceId={view.sourceId}
                      kind="vocab"
                      index={word.index}
                      cardId={word.cardId}
                      title={word.baseForm}
                      spoken={word.reading}
                      rate={rate}
                      marked={view.partial}
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <p lang="ja" className="min-w-0 text-lg">
                          {word.surface}
                          <span className="ml-2 text-sm text-muted-foreground">
                            {word.reading}
                          </span>
                        </p>
                        <LookupBadge count={word.lookupCount} />
                      </div>
                      <p className="mt-1 text-sm leading-6">
                        <span lang="ja">{word.partOfSpeech}</span>・{word.meaningZh}
                      </p>
                      {word.baseForm !== word.surface || word.inflection ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          基本形{" "}
                          <span lang="ja">
                            {word.baseForm}
                            {word.baseReading ? `（${word.baseReading}）` : ""}
                          </span>
                          {word.inflection ? (
                            <>
                              ・<span lang="ja">{word.inflection}</span>
                            </>
                          ) : null}
                        </p>
                      ) : null}
                    </AnalysisCardRow>
                  ))}
                </ul>
              </section>
            ) : null}

            {grammarPoints.length > 0 ? (
              <section className="flex min-w-0 flex-col gap-3">
                <h2 className="text-sm font-medium text-primary">文法</h2>
                <ul className="flex flex-col gap-3">
                  {grammarPoints.map((point) => (
                    <AnalysisCardRow
                      key={point.index}
                      sourceId={view.sourceId}
                      kind="grammar"
                      index={point.index}
                      cardId={point.cardId}
                      title={point.pattern}
                      spoken={point.surface}
                      rate={rate}
                      marked={view.partial}
                    >
                      <p lang="ja" className="text-lg">
                        {point.pattern}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        文中是「<span lang="ja">{point.surface}</span>」
                      </p>
                      <p className="mt-1 text-sm leading-6">{point.meaningZh}</p>
                      {point.noteZh ? (
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                          {point.noteZh}
                        </p>
                      ) : null}
                    </AnalysisCardRow>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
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
                  <span lang="ja">{correction.original}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">改成 </span>
                  <span lang="ja">{correction.corrected}</span>
                </p>
                <p className="mt-1 text-muted-foreground">{correction.reasonZh}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sentences.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-primary">句子</h2>
          <ul className="flex flex-col gap-3">
            {sentences.map((sentence) => (
              <AnalysisCardRow
                key={sentence.index}
                sourceId={view.sourceId}
                kind="sentence"
                index={sentence.index}
                cardId={sentence.cardId}
                title={sentence.headline}
                spoken={sentence.headline}
                rate={rate}
              >
                <p lang="ja" className="text-lg leading-snug">
                  {sentence.headline}
                </p>
                <p className="mt-1 text-sm leading-6">{sentence.meaningZh}</p>
                {sentence.notes ? (
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {sentence.notes}
                  </p>
                ) : null}
              </AnalysisCardRow>
            ))}
          </ul>
        </section>
      ) : null}

      {view.register ? (
        <section className="rounded-2xl border px-4 py-3">
          <h2 className="text-sm font-medium text-primary">語體</h2>
          <p className="mt-1 text-sm leading-6">
            <span lang="ja">{view.register.label}</span>
            {view.register.noteZh ? `・${view.register.noteZh}` : ""}
          </p>
        </section>
      ) : null}
    </div>
  );
}
