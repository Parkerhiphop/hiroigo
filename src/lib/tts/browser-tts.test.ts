import { describe, expect, test, vi } from "vitest";

import { createBrowserTts } from "@/lib/tts/browser-tts";

class FakeUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: { voiceURI: string; name: string; lang: string } | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

describe("createBrowserTts", () => {
  test("speaks one utterance in ja-JP at the requested rate", () => {
    const voices = [
      {
        voiceURI: "ja-JP-kyoko",
        name: "Kyoko",
        lang: "ja-JP",
        default: false,
        localService: true,
      },
    ];
    const spoken: FakeUtterance[] = [];
    const synth = {
      speak: (utterance: FakeUtterance) => {
        spoken.push(utterance);
      },
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: () => voices,
    };

    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    const tts = createBrowserTts(() => synth as never);
    tts.speak("せいぶつ", { rate: 0.75, voiceURI: "ja-JP-kyoko" });

    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.text).toBe("せいぶつ");
    expect(spoken[0]?.lang).toBe("ja-JP");
    expect(spoken[0]?.rate).toBe(0.75);
    expect(spoken[0]?.voice?.voiceURI).toBe("ja-JP-kyoko");
    spoken[0]?.onend?.();
    vi.unstubAllGlobals();
  });

  test("reports when speech synthesis is missing", () => {
    const errors: string[] = [];
    const tts = createBrowserTts(() => null);
    tts.speak("こんにちは", { onerror: (message) => errors.push(message) });
    expect(errors).toEqual(["unavailable"]);
    expect(tts.getVoices()).toEqual([]);
  });
});
