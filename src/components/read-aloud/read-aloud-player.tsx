"use client";

import { useEffect, useRef, useState } from "react";

import { BulkGenerate } from "@/components/read-aloud/bulk-generate";
import { ReadingHistory } from "@/components/read-aloud/reading-history";
import { ReadingLengthGuide } from "@/components/read-aloud/reading-length-guide";
import { TtsEngineNotice } from "@/components/tts/engine-notice";
import {
  JapaneseVoiceNotice,
  JapaneseVoiceSelect,
  RegenerateButton,
} from "@/components/tts/speak-button";
import { useJapaneseVoices, useTts } from "@/components/tts/tts-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useReadAloudText, writeReadAloudText } from "@/lib/read-aloud/draft";
import {
  listReadingSessions,
  startReadingSession,
  type ReadingSessionView,
} from "@/lib/read-aloud/actions";
import { splitSentences } from "@/lib/read-aloud/split-sentences";
import {
  normalizeReadingText,
  READING_SOFT_CHAR_LIMIT,
  READING_TITLE_MAX,
  sortReadingSessions,
} from "@/lib/read-aloud/session";

type Phase = "idle" | "speaking" | "gap" | "paused" | "paused-gap";

export function ReadAloudPlayer() {
  const text = useReadAloudText();
  const sentences = splitSentences(text);
  const tts = useTts();
  const { voices } = useJapaneseVoices();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [loop, setLoop] = useState(false);
  const [mode, setMode] = useState<"whole" | "segments">("segments");
  const [selectedText, setSelectedText] = useState("");
  const passageRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modeRef = useRef(mode);
  const practiceRef = useRef<string | null>(null);
  const spokenRef = useRef("");
  const [rate, setRate] = useState(1);
  const [gapSec, setGapSec] = useState(1);
  const [voiceURI, setVoiceURI] = useState("");
  const [sessions, setSessions] = useState<ReadingSessionView[]>([]);
  const [title, setTitle] = useState("");
  const pendingPlay = useRef(false);
  const textRef = useRef(text);
  const titleRef = useRef("");
  const loadedRef = useRef<{ id: string; text: string } | null>(null);
  const playAtRef = useRef<(index: number) => void>(() => {});

  const sentencesRef = useRef(sentences);
  const indexRef = useRef(index);
  const loopRef = useRef(loop);
  const rateRef = useRef(rate);
  const gapRef = useRef(gapSec);
  const voiceRef = useRef(voiceURI);
  const phaseRef = useRef(phase);
  const runRef = useRef(0);
  const gapTimer = useRef<number | null>(null);
  const pendingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listReadingSessions()
      .then((rows) => {
        if (!cancelled) setSessions((current) => mergeSessions(current, rows));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    sentencesRef.current = sentences;
    textRef.current = text;
    titleRef.current = title;
    indexRef.current = index;
    loopRef.current = loop;
    rateRef.current = rate;
    gapRef.current = gapSec;
    voiceRef.current = voiceURI;
    phaseRef.current = phase;
    modeRef.current = mode;
  }, [sentences, index, loop, rate, gapSec, voiceURI, phase, text, title, mode]);

  useEffect(() => {
    if (!pendingPlay.current) return;
    pendingPlay.current = false;
    playAtRef.current(0);
  }, [text, sentences]);

  const current = sentences.length === 0 ? 0 : Math.min(index, sentences.length - 1);
  const activeVoice = voices.some((voice) => voice.voiceURI === voiceURI)
    ? voiceURI
    : (voices[0]?.voiceURI ?? "");

  useEffect(() => {
    const update = () => {
      const selection = window.getSelection();
      const passage = passageRef.current;
      setSelectedText(
        passage &&
          selection &&
          passage.contains(selection.anchorNode) &&
          passage.contains(selection.focusNode)
          ? selection.toString().trim()
          : "",
      );
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);

  useEffect(
    () => () => {
      runRef.current += 1;
      if (gapTimer.current !== null) window.clearTimeout(gapTimer.current);
      tts.cancel();
    },
    [tts],
  );

  useEffect(() => {
    tts.setPlaybackRate?.(rate);
  }, [rate, tts]);

  function clearGap() {
    if (gapTimer.current !== null) {
      window.clearTimeout(gapTimer.current);
      gapTimer.current = null;
    }
  }

  function stop() {
    runRef.current += 1;
    pendingRef.current = null;
    clearGap();
    tts.cancel();
    phaseRef.current = "idle";
    setPhase("idle");
  }

  async function remember(value: string) {
    const requestedTitle = titleRef.current;
    const result = await startReadingSession(value, requestedTitle);
    if (!result.ok) return;
    if (normalizeReadingText(textRef.current) === normalizeReadingText(value)) {
      loadedRef.current = { id: result.session.id, text: result.session.text };
    }
    setSessions((current) => mergeSessions(current, [result.session]));
  }

  function reopen(session: ReadingSessionView) {
    stop();
    phaseRef.current = "idle";
    titleRef.current = session.title;
    setTitle(session.title);
    loadedRef.current = { id: session.id, text: session.text };
    if (textRef.current === session.text) {
      playAt(0);
      return;
    }
    pendingPlay.current = true;
    writeReadAloudText(session.text);
  }

  function onUpdated(previous: ReadingSessionView, session: ReadingSessionView) {
    if (loadedRef.current?.id !== session.id) return;
    if (normalizeReadingText(textRef.current) !== normalizeReadingText(previous.text))
      return;
    loadedRef.current = { id: session.id, text: session.text };
    titleRef.current = session.title;
    setTitle(session.title);
    if (textRef.current === session.text) return;
    stop();
    phaseRef.current = "idle";
    setIndex(0);
    writeReadAloudText(session.text);
  }

  function schedule(run: number, next: () => void) {
    const wait =
      modeRef.current === "whole" && !practiceRef.current
        ? 0
        : Math.max(0, Math.round(gapRef.current * 1000));
    pendingRef.current = next;
    if (wait > 0) setPhase("gap");
    gapTimer.current = window.setTimeout(() => {
      gapTimer.current = null;
      pendingRef.current = null;
      if (runRef.current !== run) return;
      next();
    }, wait);
  }

  function playAt(nextIndex: number, practice: string | null = null) {
    const list = sentencesRef.current;
    if (list.length === 0) return;
    if (phaseRef.current === "idle") void remember(textRef.current);
    const clamped = Math.max(0, Math.min(nextIndex, list.length - 1));
    practiceRef.current = practice;
    const sentence =
      practice ?? (modeRef.current === "whole" ? textRef.current : list[clamped]);
    if (!sentence) return;
    const run = ++runRef.current;
    pendingRef.current = null;
    clearGap();
    setIndex(clamped);
    phaseRef.current = "speaking";
    setPhase("speaking");
    spokenRef.current = sentence;
    const voice = voiceRef.current || activeVoice;
    tts.speak(sentence, {
      rate: rateRef.current,
      lang: "ja-JP",
      voiceURI: voice || undefined,
      onstart: () => {
        if (
          runRef.current !== run ||
          modeRef.current !== "segments" ||
          practice ||
          loopRef.current
        )
          return;
        const next = sentencesRef.current[clamped + 1];
        if (next) tts.preload?.(next);
      },
      onend: () => {
        if (runRef.current !== run) return;
        if (loopRef.current) {
          schedule(run, () => playAt(clamped, practice));
          return;
        }
        if (
          !practice &&
          modeRef.current === "segments" &&
          clamped + 1 < sentencesRef.current.length
        ) {
          schedule(run, () => playAt(clamped + 1));
          return;
        }
        phaseRef.current = "idle";
        setPhase("idle");
      },
      onerror: () => {
        if (runRef.current !== run) return;
        phaseRef.current = "idle";
        setPhase("idle");
      },
    });
  }

  playAtRef.current = playAt;

  function pause() {
    if (phaseRef.current === "gap") {
      clearGap();
      setPhase("paused-gap");
      return;
    }
    if (phaseRef.current === "speaking") {
      tts.pause();
      setPhase("paused");
    }
  }

  function resume() {
    if (phaseRef.current === "paused-gap") {
      const next = pendingRef.current;
      pendingRef.current = null;
      setPhase("speaking");
      next?.();
      return;
    }
    if (phaseRef.current === "paused") {
      tts.resume();
      setPhase("speaking");
    }
  }

  function onText(value: string) {
    stop();
    setIndex(0);
    if (
      loadedRef.current &&
      normalizeReadingText(value) !== normalizeReadingText(loadedRef.current.text)
    ) {
      loadedRef.current = null;
      onTitle("");
    }
    textRef.current = value;
    setSelectedText("");
    practiceRef.current = null;
    writeReadAloudText(value);
  }

  function clearDraft() {
    loadedRef.current = null;
    onTitle("");
    onText("");
    textareaRef.current?.focus();
  }

  function onTitle(value: string) {
    titleRef.current = value;
    setTitle(value);
  }

  const playing = phase === "speaking" || phase === "gap";
  const paused = phase === "paused" || phase === "paused-gap";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <header>
        <h1 className="font-display text-4xl tracking-tight">跟讀</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          貼上筆記或面試稿，選擇連續朗讀或分段跟唸。也可以在文章裡點一句，或反白單字練發音。
        </p>
      </header>

      <JapaneseVoiceNotice />
      <TtsEngineNotice />

      <div className="flex flex-col gap-2">
        <Label htmlFor="read-aloud-title">標題（選填）</Label>
        <Input
          id="read-aloud-title"
          type="text"
          value={title}
          maxLength={READING_TITLE_MAX}
          placeholder="標題（選填）"
          className="h-11"
          onChange={(event) => onTitle(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="read-aloud-text">朗讀文字</Label>
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            disabled={!text && !title}
            onClick={clearDraft}
          >
            清空
          </Button>
        </div>
        <Textarea
          ref={textareaRef}
          id="read-aloud-text"
          lang="ja"
          value={text}
          onChange={(event) => onText(event.target.value)}
          rows={8}
          className="min-h-56 text-base leading-7 md:text-base"
          placeholder={`貼上要朗讀的話稿（一分半約 ${READING_SOFT_CHAR_LIMIT} 字以內）`}
        />
        <ReadingLengthGuide value={text} />
      </div>

      <div
        role="group"
        aria-label="播放控制"
        className="sticky top-16 z-[5] -mx-4 flex flex-col gap-1.5 border-y bg-background/95 px-4 py-2.5 backdrop-blur"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div
            role="group"
            aria-label="朗讀模式"
            className="flex h-10 shrink-0 rounded-lg border bg-muted p-0.5"
          >
            {(["whole", "segments"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                className="rounded-md px-2.5 text-sm font-medium text-muted-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
                onClick={() => {
                  stop();
                  practiceRef.current = null;
                  setIndex(0);
                  modeRef.current = value;
                  setMode(value);
                }}
              >
                {value === "whole" ? "唸整段" : "分段唸"}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {playing ? (
              <Button type="button" className="h-10 px-2.5" onClick={pause}>
                暫停
              </Button>
            ) : paused ? (
              <Button type="button" className="h-10 px-2.5" onClick={resume}>
                繼續
              </Button>
            ) : (
              <Button
                type="button"
                className="h-10 px-2.5"
                disabled={sentences.length === 0}
                onClick={() => playAt(mode === "whole" ? 0 : current)}
              >
                播放
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="h-10 px-2.5"
              onClick={stop}
              disabled={phase === "idle"}
            >
              停止
            </Button>
            <Button
              type="button"
              variant={loop ? "default" : "outline"}
              className="h-10 px-2.5"
              aria-pressed={loop}
              onClick={() => {
                loopRef.current = !loopRef.current;
                setLoop(loopRef.current);
              }}
            >
              {mode === "whole" && !practiceRef.current ? "重複整段" : "重複這句"}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {sentences.length === 0
            ? "還沒有句子"
            : mode === "whole"
              ? "整段連續朗讀"
              : `第 ${current + 1} / ${sentences.length} 句`}
        </p>
      </div>
      <section aria-label="朗讀設定" className="flex flex-col gap-3 border-b pb-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="flex items-center justify-between font-medium">
            語速
            <span className="font-normal text-muted-foreground">{rate.toFixed(2)}×</span>
          </span>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.25}
            value={rate}
            aria-label="語速"
            onChange={(event) => setRate(Number(event.target.value))}
          />
        </label>

        {mode === "segments" ? (
          <label className="flex flex-col gap-1 text-sm">
            <span className="flex items-center justify-between font-medium">
              句間停頓
              <span className="font-normal text-muted-foreground">
                {gapSec.toFixed(1)} 秒
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={3}
              step={0.5}
              value={gapSec}
              aria-label="句間停頓"
              onChange={(event) => setGapSec(Number(event.target.value))}
            />
          </label>
        ) : null}

        <p className="text-xs text-muted-foreground">
          語速只改變播放速度，不會重新產生 AI 語音。
        </p>
        <JapaneseVoiceSelect value={voiceURI} onChange={setVoiceURI} />
        <RegenerateButton
          text={
            phase !== "idle"
              ? spokenRef.current
              : mode === "whole"
                ? text
                : (sentences[current] ?? "")
          }
          rate={rate}
        />
      </section>

      {sentences.length > 0 ? (
        <section aria-label="朗讀文章" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">點句子，練發音</h2>
            <Button
              variant="outline"
              disabled={!selectedText}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                if (selectedText) playAt(current, selectedText);
              }}
            >
              朗讀選取文字
            </Button>
          </div>
          <div
            ref={passageRef}
            data-reading-passage=""
            lang="ja"
            className="text-lg leading-loose break-words whitespace-pre-wrap select-text"
          >
            {sentences.map((sentence, sentenceIndex) => (
              <span
                key={`${sentenceIndex}-${sentence}`}
                data-reading-sentence=""
                data-active={
                  mode === "segments" && !practiceRef.current && sentenceIndex === current
                    ? "true"
                    : "false"
                }
                role="button"
                tabIndex={0}
                className="cursor-pointer rounded-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring data-[active=true]:bg-accent"
                onClick={() => {
                  if (window.getSelection()?.toString().trim()) return;
                  playAt(sentenceIndex, sentence);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    playAt(sentenceIndex, sentence);
                  }
                }}
              >
                {sentence}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer py-2 text-muted-foreground">
          預先產生 AI 語音
        </summary>
        <BulkGenerate
          key={mode + text}
          sentences={mode === "whole" ? (text.trim() ? [text] : []) : sentences}
        />
      </details>

      <ReadingHistory
        sessions={sessions}
        onChange={setSessions}
        onReopen={reopen}
        onUpdated={onUpdated}
      />
    </div>
  );
}

function mergeSessions(
  current: ReadingSessionView[],
  incoming: ReadingSessionView[],
): ReadingSessionView[] {
  const map = new Map(incoming.map((item) => [item.id, item]));
  for (const item of current) {
    const previous = map.get(item.id);
    if (!previous || previous.lastPlayedAt < item.lastPlayedAt) map.set(item.id, item);
  }
  return sortReadingSessions([...map.values()]);
}
