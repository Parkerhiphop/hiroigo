import { z } from "zod";

import { dedupeKeyForCard } from "@/lib/cards/dedupe";
import { CARD_TYPES, type CardType } from "@/lib/cards/types";

const meaning = z.string().trim().min(1, "請填寫中文意思").max(2000);
const notes = z.string().trim().max(4000);
const tags = z.string().trim().max(400);
const snippet = z.string().trim().max(4000);
const translation = z.string().trim().max(4000);
const contextNote = z.string().trim().max(2000);

const shared = {
  meaningZh: meaning,
  notes,
  tags,
  snippet,
  translation,
  contextNote,
};

export const cardFormSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("vocab"),
    lemma: z.string().trim().min(1, "請填寫字典形").max(200),
    reading: z.string().trim().min(1, "請填寫讀音").max(200),
    ...shared,
  }),
  z.object({
    type: z.literal("grammar"),
    pattern: z.string().trim().min(1, "請填寫句型").max(500),
    ...shared,
  }),
  z.object({
    type: z.literal("sentence"),
    text: z.string().trim().min(1, "請填寫句子").max(4000),
    ...shared,
  }),
]);

export type CardForm = z.infer<typeof cardFormSchema>;

export function cardFormFromFormData(formData: FormData) {
  return cardFormSchema.safeParse({
    type: formData.get("type"),
    lemma: String(formData.get("lemma") ?? ""),
    reading: String(formData.get("reading") ?? ""),
    pattern: String(formData.get("pattern") ?? ""),
    text: String(formData.get("text") ?? ""),
    meaningZh: String(formData.get("meaningZh") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    tags: String(formData.get("tags") ?? ""),
    snippet: String(formData.get("snippet") ?? ""),
    translation: String(formData.get("translation") ?? ""),
    contextNote: String(formData.get("contextNote") ?? ""),
  });
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  const parsed: string[] = [];
  for (const part of input.split(/[,、]/)) {
    const tag = part.trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    parsed.push(tag);
    if (parsed.length >= 20) break;
  }
  return parsed;
}

export function formDedupeKey(card: CardForm): string {
  return dedupeKeyForCard(card);
}

export function isKnownCardType(value: string): value is CardType {
  return (CARD_TYPES as readonly string[]).includes(value);
}
