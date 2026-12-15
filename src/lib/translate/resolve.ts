import "server-only";

import { isFakeAiEnabled, readServerEnv } from "@/lib/ai/env";

import { FakeTranslator } from "./fake";
import { GoogleTranslator } from "./google";
import type { Translator } from "./types";

export function resolveTranslator(
  env: Record<string, string | undefined> = process.env,
): Translator | null {
  if (isFakeAiEnabled(env)) return new FakeTranslator();
  const apiKey = readServerEnv(env, "GOOGLE_TRANSLATE_API_KEY");
  return apiKey ? new GoogleTranslator({ apiKey }) : null;
}
