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
import { createCloudTts } from "@/lib/tts/cloud-tts";
import type {
  TtsEngineStatus,
  TtsProvider as TtsClient,
  TtsVoice,
} from "@/lib/tts/types";
import { japaneseVoices } from "@/lib/tts/voices";

const TtsContext = createContext<TtsClient | null>(null);
const TtsStatusContext = createContext<TtsEngineStatus | null>(null);

export function TtsProvider({
  children,
  provider,
}: {
  children: ReactNode;
  provider?: TtsClient;
}) {
  const [status, setStatus] = useState<TtsEngineStatus | null>(null);
  const value = useMemo(() => {
    if (provider) return provider;
    return createCloudTts(getBrowserTts(), { onStatus: setStatus });
  }, [provider]);
  return (
    <TtsContext.Provider value={value}>
      <TtsStatusContext.Provider value={status}>{children}</TtsStatusContext.Provider>
    </TtsContext.Provider>
  );
}

export function useTts(): TtsClient {
  const value = useContext(TtsContext);
  if (!value) throw new Error("TtsProvider is missing");
  return value;
}

export function useTtsStatus(): TtsEngineStatus | null {
  return useContext(TtsStatusContext);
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
