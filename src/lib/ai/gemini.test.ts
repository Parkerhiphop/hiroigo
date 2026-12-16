import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  costForUsage,
  geminiGenerateBody,
  parseGeminiHttp,
  redactSecret,
} from "@/lib/ai/gemini";

const model = "gemini-3.5-flash-lite";

describe("parseGeminiHttp", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("joins answer parts and bills thinking tokens as output", () => {
    const parsed = parseGeminiHttp({
      status: 200,
      model,
      apiKey: "secret",
      body: JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "hidden" },
                { text: '{"result":' },
                { text: "1}" },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 11,
          candidatesTokenCount: 4,
          thoughtsTokenCount: 6,
        },
      }),
    });
    expect(parsed.ok).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
    if (parsed.ok) {
      expect(parsed.text).toBe('{"result":1}');
      expect(parsed.usage).toEqual({
        provider: "gemini",
        model,
        inputTokens: 11,
        outputTokens: 10,
      });
      expect(costForUsage(parsed.usage)).toBe("0.00002830");
    }
  });

  test("logs the HTTP status, model, and redacted Gemini error body once", () => {
    const apiKey = "test-gemini-api-key";
    const message = "API key is not authorized for this project";

    parseGeminiHttp({
      status: 403,
      model,
      apiKey,
      body: JSON.stringify({
        error: { code: 403, message: `${message}: ${apiKey}` },
      }),
    });

    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`HTTP 403 model=${model}`),
    );
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(`${message}: [redacted]`),
    );
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining(apiKey));
  });

  test("returns a status error and still keeps usage when the HTTP call fails", () => {
    const parsed = parseGeminiHttp({
      status: 429,
      model,
      apiKey: "secret",
      body: JSON.stringify({
        error: { message: "slow down secret" },
        usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 0 },
      }),
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).toContain("429");
      expect(parsed.usage?.inputTokens).toBe(2);
    }
  });

  test("sends inline audio without forcing a JSON schema", () => {
    const body = geminiGenerateBody({
      system: "Transcribe.",
      parts: [
        { text: "Transcribe this recording." },
        { inlineData: { mimeType: "audio/webm", data: "AAAA" } },
      ],
      maxOutputTokens: 4096,
    });
    expect(body.contents[0]?.parts[1]).toEqual({
      inlineData: { mimeType: "audio/webm", data: "AAAA" },
    });
    expect(body.generationConfig).not.toHaveProperty("responseMimeType");
    expect(body.generationConfig).not.toHaveProperty("responseJsonSchema");
  });

  test("redacts the API key from logged text", () => {
    expect(redactSecret("key=super-secret leaked", "super-secret")).toBe(
      "key=[redacted] leaked",
    );
  });
});
