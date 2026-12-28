import { z } from "zod";

import { dedupeKeyForCard } from "@/lib/cards/dedupe";
import { CARD_TYPES, type CardType } from "@/lib/cards/types";

const optionalMeaning = z.string().trim().max(2000);
const meaning = optionalMeaning.min(1, "請填寫中文意思");
const notes = z.string().trim().max(4000);
const tags = z.string().trim().max(400);
const snippet = z.string().trim().max(4000);
const translation = z.string().trim().max(4000);
const contextNote = z.string().trim().max(2000);

const vocab = z.object({
  type: z.literal("vocab"),
  lemma: z.string().trim().min(1, "請填寫字典形").max(200),
  reading: z.string().trim().min(1, "請填寫讀音").max(200),
});
const grammar = z.object({
  type: z.literal("grammar"),
  pattern: z.string().trim().min(1, "請填寫句型").max(500),
});
const sentence = z.object({
  type: z.literal("sentence"),
  text: z.string().trim().min(1, "請填寫句子").max(4000),
});

const shared = { meaningZh: meaning, notes, tags, snippet, translation, contextNote };
export const cardFormSchema = z.discriminatedUnion("type", [
  vocab.extend(shared),
  grammar.extend(shared),
  sentence.extend(shared),
]);

function cardEditSchema(meaningZh = meaning) {
  const fields = { meaningZh, notes };
  return z.discriminatedUnion("type", [
    vocab.extend(fields),
    grammar.extend(fields),
    sentence.extend(fields),
  ]);
}

const editWithMeaning = cardEditSchema();
const editWithoutMeaning = cardEditSchema(optionalMeaning);
const contextEditSchema = z.object({
  snippet: snippet.min(1, "請填寫例句"),
  translation,
  contextNote,
});

export type CardEdit = z.infer<typeof editWithMeaning>;
export type ContextEdit = z.infer<typeof contextEditSchema>;

export function cardEditFromFormData(
  formData: FormData,
  type: CardType,
  storedMeaning: string | null,
) {
  const schema = storedMeaning?.trim() ? editWithMeaning : editWithoutMeaning;
  return schema.safeParse(
    { ...cardFormValues(formData), type },
    { error: editLengthError },
  );
}

export function contextEditFromFormData(formData: FormData) {
  return contextEditSchema.safeParse(cardFormValues(formData), {
    error: editLengthError,
  });
}

function editLengthError(issue: z.core.$ZodRawIssue) {
  if (issue.code === "too_big") return `最多可填 ${issue.maximum} 個字。`;
}

export type CardForm = z.infer<typeof cardFormSchema>;

export function cardFormFromFormData(formData: FormData) {
  return cardFormSchema.safeParse(cardFormValues(formData));
}

function cardFormValues(formData: FormData) {
  return {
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
  };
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
