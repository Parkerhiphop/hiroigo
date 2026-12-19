import {
  canonicalizeGrammarPattern,
  normalizeLemma,
  normalizeReading,
} from "@/lib/cards/dedupe";
import { lookupKeyId } from "@/lib/lookup/keys";
import type { CardType } from "@/lib/cards/types";

import type { AnalyzeResponse, SuggestedCard, TranslateResponse } from "./schema";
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
  | { status: "saved"; patch?: import("@/lib/lookup/index-payload").LookupPatch };

export function toAnalyzeView(
  sourceId: string,
  response: AnalyzeResponse,
  savedKeys: ReadonlySet<string>,
): AnalyzeView {
  const register = response.result.register;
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
    suggestions: toSuggestionViews(response.suggestedCards, savedKeys),
  };
}

export type TranslateView = Pick<TranslateResponse, "interpretations" | "noteZh"> & {
  sourceId: string;
  suggestions: SuggestionView[];
};

export type TranslateActionState =
  null | { status: "error"; message: string } | { status: "ok"; view: TranslateView };

export function toTranslateView(
  sourceId: string,
  response: TranslateResponse,
  savedKeys: ReadonlySet<string>,
): TranslateView {
  return {
    sourceId,
    interpretations: response.interpretations,
    noteZh: response.noteZh,
    suggestions: toSuggestionViews(response.suggestedCards, savedKeys),
  };
}

function toSuggestionViews(
  cards: SuggestedCard[],
  savedKeys: ReadonlySet<string>,
): SuggestionView[] {
  return markSaved(
    cards.map((card, index) => prepareSuggestion(card, index)),
    savedKeys,
  ).map(
    ({ index, type, typeLabel, headline, reading, meaningZh, notes, spoken, saved }) => ({
      index,
      type,
      typeLabel,
      headline,
      reading,
      meaningZh,
      notes,
      spoken,
      saved,
    }),
  );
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
