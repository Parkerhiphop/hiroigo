/** Limits match the card form: lemma 200, snippet kept short for a translate call. */
export const TRANSLATE_WORD_MAX = 200;
export const TRANSLATE_EXAMPLE_MAX = 500;

export type TranslateFieldsInput = { word: string; example: string };

export type TranslateFieldsResult =
  | { status: "ok"; meaning: string; exampleTranslation: string | null }
  | { status: "error"; message: string };

export const TRANSLATE_FAILED_MESSAGE = "翻譯失敗，請自己填中文意思";

/** Texts to send, or null when the request should not reach the translator. */
export function translateTexts(input: TranslateFieldsInput): string[] | null {
  const word = input.word.trim();
  const example = input.example.trim();
  if (!word || [...word].length > TRANSLATE_WORD_MAX) return null;
  if ([...example].length > TRANSLATE_EXAMPLE_MAX) return null;
  return example ? [word, example] : [word];
}

export type TranslateSentenceResult =
  { status: "ok"; translationZh: string } | { status: "error"; message: string };
