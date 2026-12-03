import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { lookupKeyId } from "@/lib/lookup/keys";
import type { CardType } from "@/lib/cards/types";

import type { AnalyzeResponse } from "./schema";
import { markSaved, prepareSuggestion } from "./suggestion";

export type WordView = {
  surface: string;
  reading: string;
  partOfSpeech: string;
  meaningZh: string;
  baseForm: string;
  inflection: string;
  lookupCount: number;
};

export type GrammarView = {
  surface: string;
  pattern: string;
  meaningZh: string;
  noteZh: string;
};

export type CorrectionView = {
  original: string;
  corrected: string;
  reasonZh: string;
};

export type SuggestionView = {
  index: number;
  type: CardType;
  typeLabel: string;
  headline: string;
  reading: string;
  meaningZh: string;
  notes: string;
  spoken: string;
  saved: boolean;
};

export type AnalyzeView = {
  sourceId: string;
  summaryZh: string;
  words: WordView[];
  grammarPoints: GrammarView[];
  corrections: CorrectionView[];
  register: { label: string; noteZh: string } | null;
  suggestions: SuggestionView[];
};

export type AnalyzeActionState =
  null | { status: "error"; message: string } | { status: "ok"; view: AnalyzeView };

export type SaveActionState =
  | null
  | { status: "error"; message: string }
  | { status: "saved"; saved: number; skipped: number; handledIndexes: number[] };

export function toAnalyzeView(
  sourceId: string,
  response: AnalyzeResponse,
  savedKeys: ReadonlySet<string>,
): AnalyzeView {
  const register = response.result.register;
  const suggestions = markSaved(
    response.suggestedCards.map((card, index) => prepareSuggestion(card, index)),
    savedKeys,
  );
  return {
    sourceId,
    summaryZh: response.result.summaryZh,
    words: response.result.words.map((word) => ({ ...word, lookupCount: 0 })),
    grammarPoints: response.result.grammarPoints.map((point) => ({
      ...point,
      pattern: canonicalizeGrammarPattern(point.pattern),
    })),
    corrections: response.result.corrections,
    register:
      register.label === "不適用" && !register.noteZh
        ? null
        : { label: register.label, noteZh: register.noteZh },
    suggestions: suggestions.map((suggestion) => ({
      index: suggestion.index,
      type: suggestion.type,
      typeLabel: suggestion.typeLabel,
      headline: suggestion.headline,
      reading: suggestion.reading,
      meaningZh: suggestion.meaningZh,
      notes: suggestion.notes,
      spoken: suggestion.spoken,
      saved: suggestion.saved,
    })),
  };
}

export function withLookupCounts(
  view: AnalyzeView,
  counts: ReadonlyMap<string, number>,
): AnalyzeView {
  return {
    ...view,
    words: view.words.map((word) => ({
      ...word,
      lookupCount:
        counts.get(
          lookupKeyId({
            kind: "vocab",
            lemmaKey: normalizeLemma(word.baseForm),
            readingKey: normalizeReading(word.reading),
          }),
        ) ?? 0,
    })),
  };
}
