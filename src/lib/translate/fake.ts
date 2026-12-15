import type { TranslateResult, Translator } from "./types";

/** Playwright stand-in. Text containing 訳せない makes the call fail. */
export class FakeTranslator implements Translator {
  readonly id = "fake" as const;
  readonly model = "fake-translate";

  async translate(texts: readonly string[]): Promise<TranslateResult> {
    if (texts.some((text) => text.includes("訳せない"))) return { ok: false };
    return { ok: true, texts: texts.map((text) => `【譯】${text}`) };
  }
}
