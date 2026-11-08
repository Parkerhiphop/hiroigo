"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { getBrowserTts } from "@/lib/tts/browser-tts";
import type { TtsProvider as TtsClient, TtsVoice } from "@/lib/tts/types";
import { japaneseVoices } from "@/lib/tts/voices";

const TtsContext = createContext<TtsClient | null>(null);

export function TtsProvider({
  children,
  provider,
}: {
  children: ReactNode;
  provider?: TtsClient;
}) {
  const value = useMemo(() => provider ?? getBrowserTts(), [provider]);
  return <TtsContext.Provider value={value}>{children}</TtsContext.Provider>;
}

export function useTts(): TtsClient {
  const value = useContext(TtsContext);
  if (!value) throw new Error("TtsProvider is missing");
  return value;
}

export function useJapaneseVoices(): { voices: TtsVoice[]; ready: boolean } {
  const tts = useTts();
  const [voices, setVoices] = useState<TtsVoice[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const update = () => {
      setVoices(japaneseVoices(tts.getVoices()));
      setReady(true);
    };
    update();
    const unsubscribe = tts.onVoicesChanged(update);
    const timer = window.setTimeout(update, 700);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [tts]);

  return { voices, ready };
}
