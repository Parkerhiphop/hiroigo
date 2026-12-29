import { Buffer } from "node:buffer";

import { streamGeminiAudio } from "@/lib/tts/providers/gemini-stream";
import type { CloudTtsProvider, SynthesizedAudio } from "@/lib/tts/providers/types";

/**
 * Gemini 3.8 Flash-Lite TTS.
 * Model: https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-lite-tts
 * Request shape: https://ai.google.dev/gemini-api/docs/speech-generation
 * Pricing: https://ai.google.dev/gemini-api/docs/pricing
 *
 * Unary responses are WAV (`audio/wav`, 24 kHz, mono, 16-bit). Japanese and
 * English are both supported languages. The model reads the transcript
 * verbatim, so a sentence can mix them. Docs do not publish a separate
 * code-switching switch.
 *
 * Changing `GEMINI_TTS_STYLE` without changing `GEMINI_TTS_CLIP_MODEL` would
 * reuse clips spoken in the old style.
 */
export const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const GEMINI_TTS_CLIP_MODEL = "gemini-3.8-flash-lite-tts";
export const GEMINI_TTS_VOICE = "Kore";
export const GEMINI_TTS_STYLE = "clear, calm, even pace";
export const GEMINI_TTS_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions";

const NAME = /^[A-Za-z0-9._-]{1,80}$/;

export function geminiVoice(override?: string): string {
  const value = override?.trim();
  return value && NAME.test(value) ? value : GEMINI_TTS_VOICE;
}

export function geminiClipModel(override?: string): string {
  const value = override?.trim();
  return value && NAME.test(value) ? value : GEMINI_TTS_CLIP_MODEL;
}

export function geminiTtsRequest(text: string, voice: string, model: string) {
  return {
    model,
    input: [
      {
        type: "user_input",
        content: [
          {
            type: "text",
            text,
            annotations: [{ type: "speech_metadata", style: GEMINI_TTS_STYLE }],
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ voice }],
    },
  };
}

export function extractGeminiAudio(
  payload: unknown,
): { data: string; mimeType: string } | null {
  const found: { data: string; mimeType: string }[] = [];
  collectAudio(payload, found);
  found.sort((left, right) => right.data.length - left.data.length);
  return found[0] ?? null;
}

export function createGeminiTtsProvider(input: {
  apiKey: string;
  voice?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): CloudTtsProvider {
  const voice = geminiVoice(input.voice);
  const model = geminiClipModel(input.model);
  const fetchImpl = input.fetchImpl ?? fetch;
  function request(text: string, signal: AbortSignal, stream = false) {
    return fetchImpl(GEMINI_TTS_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": input.apiKey,
      },
      body: JSON.stringify({
        ...geminiTtsRequest(text, voice, model),
        ...(stream ? { stream: true } : {}),
      }),
      signal,
    });
  }
  return {
    id: "gemini",
    model,
    voice,
    async synthesize(text: string): Promise<SynthesizedAudio> {
      const response = await request(text, AbortSignal.timeout(30_000));
      if (!response.ok) {
        throw new Error(`Gemini TTS failed: ${response.status}`);
      }
      const payload: unknown = await response.json();
      const audio = extractGeminiAudio(payload);
      if (!audio) throw new Error("Gemini TTS returned no audio");
      return { bytes: Buffer.from(audio.data, "base64"), mimeType: audio.mimeType };
    },
    synthesizeStream(text) {
      return streamGeminiAudio((signal) => request(text, signal, true));
    },
  };
}

function collectAudio(value: unknown, found: { data: string; mimeType: string }[]) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectAudio(item, found);
    return;
  }
  const record = value as Record<string, unknown>;
  const inline = record.inlineData ?? record.inline_data;
  if (inline && typeof inline === "object") collectAudio(inline, found);
  const data = record.data ?? record.audioContent;
  const type = record.type;
  const mime = record.mime_type ?? record.mimeType;
  if (
    typeof data === "string" &&
    data.length > 0 &&
    (type === "audio" || typeof mime === "string")
  ) {
    found.push({
      data,
      mimeType: typeof mime === "string" && mime.length > 0 ? mime : "audio/wav",
    });
  }
  for (const nested of Object.values(record)) collectAudio(nested, found);
}
