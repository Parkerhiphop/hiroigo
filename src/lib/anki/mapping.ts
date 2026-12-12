import {
  canonicalizeGrammarPattern,
  dedupeKeyForCard,
  normalizeLemma,
  normalizeReading,
  normalizeSentence,
  type DedupeInput,
} from "../cards/dedupe.ts";
import { cleanField, restoreReading } from "./clean.ts";

export const VOCAB_TYPES = [
  "Japanese (recognition&recall)-fbb3e",
  "Japanese (recognition)revised",
];
export const GRAMMAR_TYPE = "日语句型模板-209e5";
export const PAIRED_DECK = "自動詞 & 他動詞";
export const PROVERB_DECK = "諺語";

export type NoteMapping = { paired: boolean } & (
  { card: DedupeInput } | { error: "reading" | "required" | "unmapped" | "cloze" }
);

export function lines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const KANA_READING = /^[\p{Script=Hiragana}ー・/,.、。~〜()\-]+$/u;
const VARIANT_SEPARATOR = /[・/]/g;

function isKanaReading(value: string) {
  return KANA_READING.test(value) && /\p{Script=Hiragana}/u.test(value);
}

export function headwordReading(
  lemma: string,
  written: string[],
  phonetic: string[],
  allowPlainReading: boolean,
): string {
  const key = normalizeLemma(lemma).replace(VARIANT_SEPARATOR, "・");
  const index = written.findIndex(
    (line) => normalizeLemma(line).replace(VARIANT_SEPARATOR, "・") === key,
  );
  if (index === -1) {
    // A plain kana line can explicitly give the reading of a kanji headword.
    const first = normalizeReading(written[0] ?? "");
    return allowPlainReading && /\p{Script=Han}/u.test(key) && isKanaReading(first)
      ? first
      : "";
  }
  const candidate = normalizeReading(phonetic[index] ?? "");
  return isKanaReading(candidate) ? candidate : "";
}

export function mapNote(
  deck: string,
  noteType: string,
  fields: Record<string, string>,
): NoteMapping {
  const paired = deck === PAIRED_DECK && VOCAB_TYPES.includes(noteType);
  if (Object.values(fields).some((value) => /\{\{c\d+::/i.test(value))) {
    return { error: "cloze", paired };
  }

  if (noteType === GRAMMAR_TYPE) {
    const pattern = canonicalizeGrammarPattern(cleanField(fields["句型"] ?? "").text);
    return pattern && [...pattern].length <= 500
      ? { card: { type: "grammar", pattern }, paired }
      : { error: "required", paired };
  }
  if (!VOCAB_TYPES.includes(noteType)) return { error: "unmapped", paired };

  const expressions = lines(cleanField(fields.Expression ?? "").text);
  if (deck === PROVERB_DECK) {
    const text = expressions.find((line) => !/^\d+$/.test(line)) ?? "";
    return normalizeSentence(text)
      ? { card: { type: "sentence", text }, paired }
      : { error: "required", paired };
  }

  const headwords = expressions.slice(0, paired ? 2 : 1);
  const lemma = headwords.join("／");
  if (headwords.length !== (paired ? 2 : 1) || [...lemma].length > 200) {
    return { error: "required", paired };
  }
  const written = lines(cleanField(fields.Reading ?? "").text);
  const phonetic = lines(restoreReading(fields.Reading ?? ""));
  const readings = headwords.map((headword, index) =>
    headwordReading(headword, written, phonetic, index === 0),
  );
  if (readings.some((reading) => !reading)) return { error: "reading", paired };
  return { card: { type: "vocab", lemma, reading: readings.join("／") }, paired };
}

export function previewDedupe(mappings: Iterable<NoteMapping>, seen: Set<string>) {
  const counts = { new: 0, within: 0, across: 0, unparseable: 0, missingReading: 0 };
  const local = new Set<string>();
  for (const mapping of mappings) {
    if ("error" in mapping) {
      counts.unparseable++;
      if (mapping.error === "reading") counts.missingReading++;
      continue;
    }
    const key = dedupeKeyForCard(mapping.card);
    if (local.has(key)) counts.within++;
    else if (seen.has(key)) counts.across++;
    else counts.new++;
    local.add(key);
  }
  for (const key of local) seen.add(key);
  return counts;
}
