import { z } from "zod";

import type { TranslateResult, Translator } from "./types";

const ENDPOINT = "https://translation.googleapis.com/language/translate/v2";
const TIMEOUT_MS = 10_000;

const responseSchema = z.object({
  data: z.object({
    translations: z.array(z.object({ translatedText: z.string() })),
  }),
});

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** `format: "text"` should return plain text; decode entities in case it does not. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/giu, (whole, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    }
    if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

export function parseGoogleTranslateResponse(
  body: unknown,
  expected: number,
): TranslateResult {
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success || parsed.data.data.translations.length !== expected) {
    return { ok: false };
  }
  return {
    ok: true,
    texts: parsed.data.data.translations.map(({ translatedText }) =>
      decodeEntities(translatedText).trim(),
    ),
  };
}

export class GoogleTranslator implements Translator {
  readonly id = "google_translate" as const;
  readonly model = "nmt-v2";
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor({
    apiKey,
    fetchImpl = fetch,
  }: {
    apiKey: string;
    fetchImpl?: typeof fetch;
  }) {
    this.#apiKey = apiKey;
    this.#fetch = fetchImpl;
  }

  async translate(texts: readonly string[]): Promise<TranslateResult> {
    try {
      // The key goes in a header so it never appears in a logged URL.
      const response = await this.#fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.#apiKey,
        },
        body: JSON.stringify({ q: texts, source: "ja", target: "zh-TW", format: "text" }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        console.error("Google Translate failed with status", response.status);
        return { ok: false };
      }
      return parseGoogleTranslateResponse(await response.json(), texts.length);
    } catch (error) {
      console.error(
        "Google Translate request failed:",
        error instanceof Error ? error.name : "unknown",
      );
      return { ok: false };
    }
  }
}
