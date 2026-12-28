import { normalizeLemma, normalizeReading } from "@/lib/cards/dedupe";
import { lookupKeyId } from "@/lib/lookup/keys";
import type { CardType } from "@/lib/cards/types";

import type { AnalyzeResponse, SuggestedCard, TranslateResponse } from "./schema";
import { analysisCards } from "./analysis-cards";
import { markSaved, prepareSuggestion, type PreparedSuggestion } from "./suggestion";

export type WordView = {
  index: number;
  cardId: string | null;
  baseReading: string;
  surface: string;
  reading: string;
  partOfSpeech: string;
  meaningZh: string;
  baseForm: string;
  inflection: string;
  lookupCount: number;
};

export type GrammarView = {
  index: number;
  cardId: string | null;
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
  cardId: string | null;
};

export type AnalyzeView = {
  sourceId: string;
  partial?: boolean;
  summaryZh: string;
  translationZh: string;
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
  | {
      status: "saved" | "duplicate";
      cardId: string;
      tags?: string[] | null;
      patch?: import("@/lib/lookup/index-payload").LookupPatch;
    };

export function toAnalyzeView(
  sourceId: string,
  response: AnalyzeResponse,
  savedCards: ReadonlyMap<string, string>,
): AnalyzeView {
  const register = response.result.register;
  const cards = markSaved(analysisCards(response, ""), savedCards);
  return {
    sourceId,
    summaryZh: response.result.summaryZh,
    translationZh: response.result.translationZh,
    words: cards
      .filter((card) => card.type === "vocab")
      .map(({ index, cardId, reading }) => ({
        ...response.result.words[index],
        index,
        cardId: reading ? cardId : null,
        lookupCount: 0,
      })),
    grammarPoints: cards
      .filter((card) => card.type === "grammar")
      .map(({ index, cardId, pattern }) => ({
        ...response.result.grammarPoints[index],
        index,
        cardId,
        pattern,
      })),
    corrections: response.result.corrections,
    register:
      register.label === "不適用" && !register.noteZh
        ? null
        : { label: register.label, noteZh: register.noteZh },
    suggestions: cards.filter((card) => card.type === "sentence").map(toSuggestionView),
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
  savedCards: ReadonlyMap<string, string>,
): TranslateView {
  return {
    sourceId,
    interpretations: response.interpretations,
    noteZh: response.noteZh,
    suggestions: toSuggestionViews(response.suggestedCards, savedCards),
  };
}

function toSuggestionViews(
  cards: SuggestedCard[],
  savedCards: ReadonlyMap<string, string>,
): SuggestionView[] {
  return markSaved(
    cards.map((card, index) => prepareSuggestion(card, index)),
    savedCards,
  ).map(toSuggestionView);
}

function toSuggestionView({
  index,
  type,
  typeLabel,
  headline,
  reading,
  meaningZh,
  notes,
  spoken,
  cardId,
}: PreparedSuggestion & { cardId: string | null }): SuggestionView {
  return { index, type, typeLabel, headline, reading, meaningZh, notes, spoken, cardId };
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
            readingKey: normalizeReading(word.baseReading || word.reading),
          }),
        ) ?? 0,
    })),
  };
}
