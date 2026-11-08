export const CARD_TYPES = ["vocab", "grammar", "sentence"] as const;

export type CardType = (typeof CARD_TYPES)[number];

export const CARD_TYPE_LABEL: Record<CardType, string> = {
  vocab: "單字",
  grammar: "文法",
  sentence: "句子",
};

export function isCardType(value: string): value is CardType {
  return (CARD_TYPES as readonly string[]).includes(value);
}
