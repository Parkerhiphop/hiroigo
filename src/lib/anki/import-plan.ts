import {
  dedupeKeyForCard,
  normalizeLemma,
  normalizeReading,
  normalizeSentence,
} from "../cards/dedupe.ts";
import { splitSentences } from "../read-aloud/split-sentences.ts";
import { TokenizerCoverageError } from "../tokenize/lindera.ts";
import type { Tokenizer } from "../tokenize/types.ts";
import { cleanField, cleanFieldLines, restoreReading } from "./clean.ts";
import { headwordReading, lines, mapNote, PROVERB_DECK } from "./mapping.ts";

export type ImportNote = {
  id: number;
  guid: string;
  type: string;
  cloze?: boolean;
  deck: string;
  decks: string[];
  tags: string[];
  fields: Record<string, string>;
};

type AudioLine = { text: string; sounds: string[] };
type Context = {
  snippet: string;
  translation?: string;
  note?: string;
  sounds: string[];
};

type ImportMapping =
  | { error: "reading_unresolved" | "required" }
  | { skip: "cloze" | "unmapped" }
  | {
      card: {
        type: string;
        lemma?: string;
        reading?: string;
        pattern?: string;
        text?: string;
        dedupe_key: string;
        meaning_zh?: string;
        notes?: string;
        tags: string[];
      };
      headline: string;
      sounds: string[];
      contexts: Context[];
    };

function audioLines(value: string): AudioLine[] {
  const result: AudioLine[] = [];
  const leadingSounds: string[] = [];
  for (const line of cleanFieldLines(value)) {
    if (line.text) {
      if (leadingSounds.length) line.sounds.unshift(...leadingSounds.splice(0));
      result.push(line);
    } else {
      const sounds = result.at(-1)?.sounds ?? leadingSounds;
      sounds.push(...line.sounds);
    }
  }
  if (leadingSounds.length) result.push({ text: "", sounds: leadingSounds });
  return result;
}

function exampleContexts(examples: AudioLine[]) {
  const contexts = new Map<string, Context>();
  for (const example of examples) {
    const snippet = example.text.replace(/^(?:例\s*[:：]|-\s*)/u, "").trim();
    if (!snippet) continue;
    const sentences = splitSentences(snippet);
    // One recording can cover the whole paragraph. Keep its text intact so
    // playback always corresponds to the example the user can see.
    for (const sentence of example.sounds.length ? [snippet] : sentences) {
      const key = normalizeSentence(sentence);
      if (!key) continue;
      const context = contexts.get(key) ?? { snippet: sentence, sounds: [] };
      context.sounds.push(...example.sounds);
      contexts.set(key, context);
    }
  }
  return [...contexts.values()];
}

function glossAndTranslations(meaning: string, contexts: Context[], proverb: boolean) {
  const paragraphs = lines(meaning);
  const marked = paragraphs.flatMap((line) =>
    [...line.matchAll(/(?:^|\s)例\s*[:：]\s*(.+?)(?=\s+例\s*[:：]|$)/gu)].map((match) =>
      match[1].trim(),
    ),
  );
  const translations = proverb ? paragraphs.slice(1) : marked;
  if (translations.length && translations.length === contexts.length) {
    for (const [index, value] of translations.entries()) {
      // A bilingual example often uses “Japanese / Chinese”.
      const [japanese, translation] = value.split(/\s*\/\s*/u, 2);
      contexts[index].translation =
        translation && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(japanese)
          ? value.slice(value.indexOf("/") + 1).trim()
          : value;
    }
    return proverb
      ? paragraphs[0]
      : paragraphs
          .map((line) => line.replace(/(?:^|\s)例\s*[:：].*$/u, "").trim())
          .filter(Boolean)
          .join("\n");
  }
  return meaning;
}

async function resolveReading(
  headword: string,
  tokenizer?: Promise<Tokenizer> | Tokenizer,
) {
  if (!tokenizer) return "";
  const engine = await tokenizer;
  const tokens = await engine.tokenize(headword).catch((error: unknown) => {
    if (error instanceof TokenizerCoverageError) return [];
    throw error;
  });
  const token = tokens[0];
  return tokens.length === 1 &&
    token.surface === headword &&
    token.partOfSpeech !== "未知"
    ? normalizeReading(token.reading)
    : "";
}

export async function mapImportNote(
  note: ImportNote,
  tokenizer?: Promise<Tokenizer> | Tokenizer,
): Promise<ImportMapping> {
  const { deck, fields, type } = note;
  if (note.cloze) return { skip: "cloze" };
  const mapped = mapNote(deck, type, fields);
  let derived = false;
  let card = "card" in mapped ? mapped.card : null;
  const expressions = audioLines(fields.Expression ?? "");
  const readings = audioLines(fields.Reading ?? "");
  const headCount = mapped.paired ? 2 : 1;

  if ("error" in mapped) {
    if (mapped.error === "cloze" || mapped.error === "unmapped")
      return { skip: mapped.error };
    if (mapped.error !== "reading") return { error: "required" };
    const headwords = expressions
      .filter((line) => line.text)
      .slice(0, headCount)
      .map((line) => line.text);
    const written = lines(cleanField(fields.Reading ?? "").text);
    const phonetic = lines(restoreReading(fields.Reading ?? ""));
    const phonetics = [];
    for (const [index, headword] of headwords.entries()) {
      const reading =
        headwordReading(headword, written, phonetic, index === 0) ||
        (await resolveReading(headword, tokenizer));
      if (!reading) return { error: "reading_unresolved" };
      phonetics.push(reading);
    }
    card = { type: "vocab", lemma: headwords.join("／"), reading: phonetics.join("／") };
    derived = true;
  }
  if (!card) return { error: "required" };

  let contexts: Context[];
  let sounds: string[];
  let notes: string | undefined;
  const clean = (field: string) => cleanField(fields[field] ?? "");
  let meaning = clean("Meaning").text;
  let headline: string;
  if (card.type === "grammar") {
    headline = card.pattern;
    meaning = clean("說明").text.replace(/^(?:説明|說明|说明)\s*[:：]\s*/u, "");
    const example = clean("日文");
    contexts = example.text
      ? [
          {
            snippet: example.text,
            translation: clean("中文").text,
            sounds: example.sounds,
          },
        ]
      : [];
    const connection = clean("接续").text.replace(/^(?:接続|接續|接续)\s*[:：]\s*/u, "");
    const remarks = ["注意1", "注意2", "注意3", "注意4"].map(clean);
    notes = [connection && `接續：${connection}`, ...remarks.map((remark) => remark.text)]
      .filter(Boolean)
      .join("\n\n");
    sounds = [...clean("句型發音").sounds, ...clean("句型").sounds];
    for (const remark of remarks) {
      if (remark.sounds.length && remark.text) {
        contexts.push({ snippet: remark.text, sounds: remark.sounds });
      } else {
        sounds.push(...remark.sounds);
      }
    }
    if (!example.text) sounds.push(...example.sounds);
  } else {
    const proverb = deck === PROVERB_DECK;
    headline = card.type === "vocab" ? card.lemma : card.text;
    const headwords = new Set(headline.split("／").map(normalizeLemma));
    const expressionHeads: AudioLine[] = [];
    const expressionExamples: AudioLine[] = [];
    let headLines = 0;
    for (const line of expressions) {
      if (line.text && !(proverb && /^\d+$/u.test(line.text))) headLines++;
      (headLines <= headCount ? expressionHeads : expressionExamples).push(line);
    }
    const readingHead = (line: AudioLine, index: number) =>
      index === 0 || !line.text || headwords.has(normalizeLemma(line.text));
    const readingExamples = readings.filter((line, index) => !readingHead(line, index));
    contexts = exampleContexts([...readingExamples, ...expressionExamples]);
    sounds = [...expressionHeads, ...readings.filter(readingHead)].flatMap(
      (line) => line.sounds,
    );
    for (const line of audioLines(fields.Meaning ?? "")) {
      const context = contexts.find(({ snippet }) =>
        normalizeLemma(line.text).includes(normalizeLemma(snippet)),
      );
      (context?.sounds ?? sounds).push(...line.sounds);
    }
    meaning = glossAndTranslations(meaning, contexts, proverb);
    if (proverb) {
      const [definition, ...unmatched] = lines(meaning);
      meaning = definition ?? "";
      notes = unmatched.join("\n");
    }
  }
  const dedupe_key = dedupeKeyForCard(card);
  if (
    [...dedupe_key].length > 4500 ||
    contexts.some(({ snippet }) => [...snippet].length > 4000)
  ) {
    return { error: "required" };
  }
  return {
    card: {
      ...card,
      dedupe_key,
      meaning_zh: meaning || undefined,
      notes: notes || undefined,
      tags: [
        ...new Set([
          ...note.tags,
          ...note.decks,
          "anki",
          ...(derived ? ["reading-derived"] : []),
        ]),
      ],
    },
    headline,
    sounds,
    contexts,
  };
}

export function planImport(
  notes: Iterable<{ guid: string; mapping: ImportMapping }>,
  keys: Set<string>,
  completed: Set<string>,
) {
  return Array.from(notes, ({ guid, mapping }) => {
    if (completed.has(guid)) return "done";
    if (!("card" in mapping)) return "skip" in mapping ? mapping.skip : mapping.error;
    const key = mapping.card.dedupe_key;
    const outcome = keys.has(key) ? "merged" : "new";
    keys.add(key);
    completed.add(guid);
    return outcome;
  });
}
