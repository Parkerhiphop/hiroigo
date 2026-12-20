import type { AnalyzeResponse, SuggestedCard } from "./schema";
import { prepareSuggestion, type PreparedSuggestion } from "./suggestion";

/**
 * Build analysis cards with the original array index, so the server can
 * reconstruct a row even after the view filters or deduplicates it.
 * A legacy inflected word with no base reading retains an empty reading:
 * it can be displayed, but the save action must reject it.
 */
export function analysisCards(
  response: AnalyzeResponse,
  input: string,
): PreparedSuggestion[] {
  const snippet = [...input].length <= 120 ? input : "";
  const defaults = {
    lemma: "",
    reading: "",
    pattern: "",
    text: "",
    tags: [],
    snippet,
    translation: "",
    contextNote: "",
  };
  const cards = [
    ...response.result.words.map((word, index) =>
      prepareSuggestion(
        {
          ...defaults,
          type: "vocab",
          lemma: word.baseForm,
          reading:
            word.baseReading || (word.baseForm === word.surface ? word.reading : ""),
          meaningZh: word.meaningZh,
          notes: word.partOfSpeech,
        },
        index,
      ),
    ),
    ...response.result.grammarPoints.map((point, index) =>
      prepareSuggestion(
        {
          ...defaults,
          type: "grammar",
          pattern: point.pattern,
          meaningZh: point.meaningZh,
          notes: point.noteZh,
        },
        index,
      ),
    ),
    ...response.suggestedCards
      .map((card: SuggestedCard, index) =>
        prepareSuggestion({ ...card, snippet, translation: "" }, index),
      )
      .filter((card) => card.type === "sentence"),
  ];
  const seen = new Set<string>();
  let sentences = 0;
  return cards.filter((card) => {
    if (seen.has(card.dedupeKey)) return false;
    if (card.type === "sentence" && sentences >= 2) return false;
    seen.add(card.dedupeKey);
    if (card.type === "sentence") sentences++;
    return true;
  });
}
