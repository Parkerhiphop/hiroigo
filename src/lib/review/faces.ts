import type { CardType } from "@/lib/cards/types";
import { cardSpokenText } from "@/lib/cards/spoken";

export type ReviewTemplate = "recognition" | "cloze";

export type CardFaceInput = {
  type: CardType;
  lemma: string | null;
  reading: string | null;
  pattern: string | null;
  text: string | null;
  meaningZh: string | null;
  notes: string | null;
  snippet: string | null;
  translation: string | null;
};

export type ReviewFaces = {
  template: ReviewTemplate;
  label: string;
  front: string;
  cloze: boolean;
  headline: string;
  reading: string | null;
  meaning: string | null;
  example: string | null;
  translation: string | null;
  notes: string | null;
  spokenFront: string;
  spokenBack: string;
};

export function templateFor(type: CardType): ReviewTemplate {
  return type === "grammar" ? "cloze" : "recognition";
}

/**
 * Grammar with an example blanks the pattern. Without a usable example the
 * front is the pattern and the back is the meaning.
 */
export function reviewFaces(card: CardFaceInput): ReviewFaces {
  if (card.type === "grammar") return grammarFaces(card);
  if (card.type === "sentence") {
    const prompt = (card.text ?? "").trim();
    return {
      template: "recognition",
      label: "句子 · 日文 → 意思",
      front: prompt,
      cloze: false,
      headline: prompt,
      reading: null,
      meaning: card.meaningZh,
      example: null,
      translation: null,
      notes: emptyToNull(card.notes),
      spokenFront: prompt,
      spokenBack: prompt,
    };
  }
  const lemma = (card.lemma ?? "").trim();
  const spoken = cardSpokenText({
    type: "vocab",
    lemma: card.lemma,
    reading: card.reading,
  });
  return {
    template: "recognition",
    label: "單字 · 日文 → 意思",
    front: lemma,
    cloze: false,
    headline: lemma,
    reading: emptyToNull(card.reading),
    meaning: card.meaningZh,
    example: emptyToNull(card.snippet),
    translation: emptyToNull(card.translation),
    notes: emptyToNull(card.notes),
    spokenFront: spoken,
    spokenBack: spoken,
  };
}

function grammarFaces(card: CardFaceInput): ReviewFaces {
  const pattern = (card.pattern ?? "").trim();
  const snippet = emptyToNull(card.snippet);
  const cloze = snippet ? blankPattern(snippet, pattern) : null;
  const spokenBack = snippet || pattern;
  if (!cloze) {
    return {
      template: "cloze",
      label: "文法 · 句型 → 意思",
      front: pattern,
      cloze: false,
      headline: pattern,
      reading: null,
      meaning: card.meaningZh,
      example: null,
      translation: null,
      notes: emptyToNull(card.notes),
      spokenFront: pattern,
      spokenBack: pattern,
    };
  }
  return {
    template: "cloze",
    label: "文法 · 填空",
    front: cloze,
    cloze: true,
    headline: pattern,
    reading: null,
    meaning: card.meaningZh,
    example: snippet,
    translation: emptyToNull(card.translation),
    notes: emptyToNull(card.notes),
    spokenFront: cloze.replaceAll("＿＿", ""),
    spokenBack,
  };
}

function blankPattern(snippet: string, pattern: string): string | null {
  const needle = pattern.replace(/^[〜~～∼]/, "").trim();
  if (!needle) return null;
  const index = snippet.indexOf(needle);
  if (index < 0) return null;
  return `${snippet.slice(0, index)}＿＿${snippet.slice(index + needle.length)}`;
}

function emptyToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}
