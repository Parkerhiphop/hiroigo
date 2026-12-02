import type { Page } from "@playwright/test";

/** Completes the current utterance when the test calls `window.__finishUtterance()`. */
export async function installSpeechMock(page: Page) {
  await page.addInitScript(() => {
    const voices = [
      {
        voiceURI: "ja-JP-mock",
        name: "Mock Japanese",
        lang: "ja-JP",
        localService: true,
        default: true,
      },
    ];
    let current: {
      onend: (() => void) | null;
      onerror: ((event: { error: string }) => void) | null;
    } | null = null;

    class FakeUtterance {
      text: string;
      rate = 1;
      lang = "";
      voice: { voiceURI: string } | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;

      constructor(text: string) {
        this.text = text;
      }
    }

    const synth = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => voices,
      addEventListener: () => {},
      removeEventListener: () => {},
      speak(utterance: FakeUtterance) {
        current = utterance;
        const history = window as unknown as { __spokenTexts?: string[] };
        (history.__spokenTexts ??= []).push(utterance.text);
        synth.speaking = true;
        synth.paused = false;
        (window as unknown as { __utteranceStarted?: boolean }).__utteranceStarted = true;
      },
      cancel() {
        if (current?.onerror) current.onerror({ error: "canceled" });
        current = null;
        synth.speaking = false;
        synth.paused = false;
      },
      pause() {
        synth.paused = true;
      },
      resume() {
        synth.paused = false;
      },
    };

    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      value: FakeUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: synth,
    });

    (window as unknown as { __finishUtterance?: () => void }).__finishUtterance = () => {
      const utterance = current;
      current = null;
      synth.speaking = false;
      utterance?.onend?.();
    };
  });
}

export async function finishUtterance(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __finishUtterance: () => void }).__finishUtterance();
  });
}
