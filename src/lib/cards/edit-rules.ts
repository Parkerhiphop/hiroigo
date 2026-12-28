import { dedupeKeyForCard, normalizeSentence } from "@/lib/cards/dedupe";
import type { CardEdit, ContextEdit } from "@/lib/cards/schema";
import { cardSpokenText } from "@/lib/cards/spoken";
import type { Database } from "@/lib/supabase/database.types";

type CardTable = Database["public"]["Tables"]["card"];
type StoredIdentity = Pick<
  CardTable["Row"],
  "type" | "lemma" | "reading" | "pattern" | "text"
>;

export function cardEditPatch(stored: StoredIdentity, edit: CardEdit) {
  const patch: Pick<
    CardTable["Update"],
    | "lemma"
    | "reading"
    | "pattern"
    | "text"
    | "dedupe_key"
    | "audio_clip_id"
    | "dict_entry_id"
    | "meaning_zh"
    | "notes"
  > = {
    meaning_zh: edit.meaningZh || null,
    notes: edit.notes || null,
  };

  if (edit.type === "vocab") {
    if (edit.lemma !== stored.lemma) patch.lemma = edit.lemma;
    if (edit.reading !== stored.reading) patch.reading = edit.reading;
    if (patch.lemma !== undefined || patch.reading !== undefined)
      patch.dict_entry_id = null;
  } else if (edit.type === "grammar") {
    if (edit.pattern !== stored.pattern) patch.pattern = edit.pattern;
  } else if (edit.text !== stored.text) {
    patch.text = edit.text;
  }

  if (
    patch.lemma !== undefined ||
    patch.reading !== undefined ||
    patch.pattern !== undefined ||
    patch.text !== undefined
  ) {
    patch.dedupe_key = dedupeKeyForCard(edit);
  }
  if (cardSpokenText(stored) !== cardSpokenText(edit)) patch.audio_clip_id = null;

  return patch;
}

export function hasDuplicateContext(
  contexts: readonly { id: string; snippet: string }[],
  snippet: string,
  exceptId?: string,
) {
  const normalized = normalizeSentence(snippet);
  return contexts.some(
    (context) =>
      context.id !== exceptId && normalizeSentence(context.snippet) === normalized,
  );
}

export function contextEditPatch(edit: ContextEdit, storedSnippet?: string) {
  return {
    translation: edit.translation || null,
    note: edit.contextNote || null,
    ...(edit.snippet !== storedSnippet
      ? { snippet: edit.snippet, audio_clip_id: null }
      : {}),
  };
}
