import { describe, expect, test, vi } from "vitest";

import { translateCharacters, translateCost } from "@/lib/translate/cost";
import { FakeTranslator } from "@/lib/translate/fake";
import {
  decodeEntities,
  GoogleTranslator,
  parseGoogleTranslateResponse,
} from "@/lib/translate/google";
import {
  TRANSLATE_EXAMPLE_MAX,
  TRANSLATE_WORD_MAX,
  translateTexts,
} from "@/lib/translate/request";

vi.mock("server-only", () => ({}));

describe("parseGoogleTranslateResponse", () => {
  test("maps each q to its translation in order and decodes entities", () => {
    expect(
      parseGoogleTranslateResponse(
        {
          data: {
            translations: [
              { translatedText: "追星活動" },
              { translatedText: "週末忙著&#39;追星&#39; &amp; 休息。" },
            ],
          },
        },
        2,
      ),
    ).toEqual({ ok: true, texts: ["追星活動", "週末忙著'追星' & 休息。"] });
  });

  test("fails when the count or shape is wrong", () => {
    expect(parseGoogleTranslateResponse({ data: { translations: [] } }, 1)).toEqual({
      ok: false,
    });
    expect(parseGoogleTranslateResponse({ error: { code: 403 } }, 1)).toEqual({
      ok: false,
    });
  });

  test("decodes hex and named entities and keeps unknown ones", () => {
    expect(decodeEntities("&#x4E00;&quot;&unknown;")).toBe('一"&unknown;');
  });
});

describe("GoogleTranslator", () => {
  test("sends ja to zh-TW as text with the key in a header, not the URL", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ data: { translations: [{ translatedText: "揣測" }] } }),
    );
    const translator = new GoogleTranslator({ apiKey: "secret-key", fetchImpl });
    await expect(translator.translate(["忖度"])).resolves.toEqual({
      ok: true,
      texts: ["揣測"],
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("secret-key");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe("secret-key");
    expect(JSON.parse(String(init.body))).toEqual({
      q: ["忖度"],
      source: "ja",
      target: "zh-TW",
      format: "text",
    });
  });

  test("returns a failure on an HTTP error or a network error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const status = new GoogleTranslator({
      apiKey: "k",
      fetchImpl: async () => new Response("{}", { status: 403 }),
    });
    await expect(status.translate(["忖度"])).resolves.toEqual({ ok: false });
    const network = new GoogleTranslator({
      apiKey: "k",
      fetchImpl: async () => {
        throw new TypeError("offline");
      },
    });
    await expect(network.translate(["忖度"])).resolves.toEqual({ ok: false });
  });
});

describe("translateTexts", () => {
  test("sends the word, plus the example when there is one", () => {
    expect(translateTexts({ word: " 推し活 ", example: "" })).toEqual(["推し活"]);
    expect(translateTexts({ word: "推し活", example: " 週末は推し活。 " })).toEqual([
      "推し活",
      "週末は推し活。",
    ]);
  });

  test("refuses an empty word or text over the limits", () => {
    expect(translateTexts({ word: " ", example: "" })).toBeNull();
    expect(
      translateTexts({ word: "あ".repeat(TRANSLATE_WORD_MAX + 1), example: "" }),
    ).toBeNull();
    expect(
      translateTexts({ word: "推し活", example: "あ".repeat(TRANSLATE_EXAMPLE_MAX + 1) }),
    ).toBeNull();
    expect(
      translateTexts({ word: "あ".repeat(TRANSLATE_WORD_MAX), example: "" }),
    ).toHaveLength(1);
  });
});

describe("translate cost", () => {
  test("counts characters by code point and bills US$20 per million", () => {
    expect(translateCharacters(["推し活", "𠮷"])).toBe(4);
    expect(translateCost(35)).toBeCloseTo(0.0007, 10);
    expect(translateCost(1_000_000)).toBe(20);
  });
});

describe("FakeTranslator", () => {
  test("prefixes text and fails on 訳せない", async () => {
    const fake = new FakeTranslator();
    await expect(fake.translate(["推し活"])).resolves.toEqual({
      ok: true,
      texts: ["【譯】推し活"],
    });
    await expect(fake.translate(["訳せない"])).resolves.toEqual({ ok: false });
  });
});

describe("resolveTranslator", () => {
  test("uses the fake only in non-production E2E and Google only with a key", async () => {
    const { resolveTranslator } = await import("@/lib/translate/resolve");
    expect(resolveTranslator({ E2E_AI_FAKE: "1", NODE_ENV: "test" })?.id).toBe("fake");
    expect(
      resolveTranslator({
        E2E_AI_FAKE: "1",
        NODE_ENV: "production",
        GOOGLE_TRANSLATE_API_KEY: "",
      }),
    ).toBeNull();
    expect(resolveTranslator({ GOOGLE_TRANSLATE_API_KEY: " k " })?.id).toBe(
      "google_translate",
    );
    expect(resolveTranslator({})).toBeNull();
  });
});
