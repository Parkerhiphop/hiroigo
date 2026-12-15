/**
 * Cloud Translation Basic (NMT) list price: US$20 per million characters.
 * Verified 2026-12-14 at https://cloud.google.com/translation/pricing.
 * The monthly US$10 free credit is ignored so the estimate never undercounts.
 */
export const TRANSLATE_USD_PER_MILLION_CHARS = 20;

export function translateCharacters(texts: readonly string[]): number {
  return texts.reduce((sum, text) => sum + [...text].length, 0);
}

export function translateCost(characters: number): number {
  return (characters * TRANSLATE_USD_PER_MILLION_CHARS) / 1_000_000;
}
