import type { TtsProvider, TtsSpeakOptions, TtsVoice } from "@/lib/tts/types";

type SynthLike = {
  speak: (utterance: SpeechSynthesisUtterance) => void;
  cancel: () => void;
  pause?: () => void;
  resume?: () => void;
  getVoices: () => SpeechSynthesisVoice[];
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

/**
 * Web Speech API (`speechSynthesis`, lang `ja-JP`). Client only: this module
 * never calls a server. One utterance per `speak` call; the read-aloud page
 * feeds it a single sentence so long scripts are not cut off.
 */
export function createBrowserTts(
  getSynth: () => SynthLike | null = defaultSynth,
): TtsProvider {
  let generation = 0;

  return {
    speak(text, options = {}) {
      const synth = getSynth();
      const spoken = text.trim();
      if (!synth || !spoken) {
        options.onerror?.("unavailable");
        return;
      }

      const token = ++generation;
      synth.cancel();
      const Utterance = speechUtterance();
      if (!Utterance) {
        options.onerror?.("unavailable");
        return;
      }

      const utterance = new Utterance(spoken);
      utterance.lang = options.lang ?? "ja-JP";
      utterance.rate = options.rate ?? 1;
      if (options.voiceURI) {
        const voice = synth
          .getVoices()
          .find((item) => item.voiceURI === options.voiceURI);
        if (voice) utterance.voice = voice;
      }
      utterance.onend = () => {
        if (token !== generation) return;
        options.onend?.();
      };
      utterance.onerror = (event) => {
        if (token !== generation) return;
        if (event.error === "interrupted" || event.error === "canceled") return;
        options.onerror?.(event.error);
      };
      synth.speak(utterance);
    },
    pause() {
      getSynth()?.pause?.();
    },
    resume() {
      getSynth()?.resume?.();
    },
    cancel() {
      generation += 1;
      getSynth()?.cancel();
    },
    getVoices() {
      const synth = getSynth();
      if (!synth) return [];
      return synth.getVoices().map(toVoice);
    },
    onVoicesChanged(listener) {
      const synth = getSynth();
      if (!synth?.addEventListener || !synth.removeEventListener) return () => {};
      synth.addEventListener("voiceschanged", listener);
      return () => synth.removeEventListener?.("voiceschanged", listener);
    },
  };
}

function toVoice(voice: SpeechSynthesisVoice): TtsVoice {
  return { voiceURI: voice.voiceURI, name: voice.name, lang: voice.lang };
}

function defaultSynth(): SynthLike | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  return window.speechSynthesis;
}

function speechUtterance(): (new (text: string) => SpeechSynthesisUtterance) | null {
  const ctor = (
    globalThis as {
      SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance;
    }
  ).SpeechSynthesisUtterance;
  return ctor ?? null;
}

let singleton: TtsProvider | null = null;

export function getBrowserTts(): TtsProvider {
  singleton ??= createBrowserTts();
  return singleton;
}

export function speak(text: string, options?: TtsSpeakOptions): void {
  getBrowserTts().speak(text, options);
}
