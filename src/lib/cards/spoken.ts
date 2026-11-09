import type { CardType } from "@/lib/cards/types";

/** Japanese to speak. Vocab uses the reading so 生物 homographs stay distinct. */
export function cardSpokenText(card: {
  type: CardType;
  lemma?: string | null;
  reading?: string | null;
  pattern?: string | null;
  text?: string | null;
}): string {
  if (card.type === "vocab") {
    return (card.reading || card.lemma || "").trim();
  }
  if (card.type === "grammar") return (card.pattern || "").trim();
  return (card.text || "").trim();
}
