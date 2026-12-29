"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useTts } from "@/components/tts/tts-provider";
import { splitSentences } from "@/lib/read-aloud/split-sentences";

export function ScriptPlayback({
  text,
  lang,
  rate,
  voiceURI,
  label,
}: {
  text: string;
  lang: "ja-JP" | "en-US";
  rate: number;
  voiceURI?: string;
  label: string;
}) {
  const tts = useTts();
  const sentences = splitSentences(text);
  const [playing, setPlaying] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    return () => {
      run.current += 1;
    };
  }, []);

  function stop() {
    run.current += 1;
    tts.cancel();
    setPlaying(false);
  }

  function speak(spoken: string, onend: () => void, onstart?: () => void) {
    tts.speak(spoken, {
      rate,
      lang,
      voiceURI,
      onend,
      onstart,
      onerror: () => {
        setPlaying(false);
      },
    });
  }

  function playAll() {
    const spoken = text.trim();
    if (!spoken) return;
    const token = ++run.current;
    setPlaying(true);
    speak(spoken, () => {
      if (run.current === token) setPlaying(false);
    });
  }

  function playSentences() {
    if (sentences.length === 0) return;
    const token = ++run.current;
    setPlaying(true);
    const step = (index: number) => {
      const sentence = sentences[index];
      if (!sentence || run.current !== token) return;
      speak(
        sentence,
        () => {
          if (run.current !== token) return;
          if (index + 1 < sentences.length) step(index + 1);
          else setPlaying(false);
        },
        () => {
          if (run.current !== token) return;
          const next = sentences[index + 1];
          if (next) tts.preload?.(next);
        },
      );
    };
    step(0);
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={!text.trim()}
        onClick={playAll}
      >
        整段朗讀{label}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={sentences.length === 0}
        onClick={playSentences}
      >
        逐句朗讀{label}
      </Button>
      {playing ? (
        <Button type="button" variant="outline" className="h-11" onClick={stop}>
          停止
        </Button>
      ) : null}
    </div>
  );
}
