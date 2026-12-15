export type TranslatorId = "google_translate" | "fake";

export type TranslateResult = { ok: true; texts: string[] } | { ok: false };

/** Japanese to Traditional Chinese machine translation. Server only. */
export interface Translator {
  readonly id: TranslatorId;
  readonly model: string;
  translate(texts: readonly string[]): Promise<TranslateResult>;
}
