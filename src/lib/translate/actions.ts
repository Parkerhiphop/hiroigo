"use server";

import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

import { translateCharacters, translateCost } from "./cost";
import {
  TRANSLATE_FAILED_MESSAGE,
  translateTexts,
  type TranslateFieldsInput,
  type TranslateFieldsResult,
} from "./request";
import { resolveTranslator } from "./resolve";

export async function translateCardFields(
  input: TranslateFieldsInput,
): Promise<TranslateFieldsResult> {
  const failed = { status: "error", message: TRANSLATE_FAILED_MESSAGE } as const;
  if (typeof input?.word !== "string" || typeof input?.example !== "string")
    return failed;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { status: "error", message: "請先登入。" };

  const texts = translateTexts(input);
  const translator = resolveTranslator();
  if (!texts || !translator) return failed;

  const result = await translator.translate(texts);
  const characters = translateCharacters(texts);
  const { error } = await supabase.from("usage_event").insert({
    user_id: userId,
    kind: "translate",
    provider: translator.id,
    model: translator.model,
    input_tokens: characters,
    output_tokens: 0,
    est_cost: translateCost(characters),
  });
  if (error) console.error("Failed to log translate usage:", error.message);

  if (!result.ok || !result.texts[0]) return failed;
  return {
    status: "ok",
    meaning: result.texts[0],
    exampleTranslation: texts.length > 1 ? (result.texts[1] ?? "") : null,
  };
}
