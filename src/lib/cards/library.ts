import type { CardType } from "@/lib/cards/types";

export type LibraryContext = {
  id: string;
  audioClipId: string | null;
  snippet: string;
  translation: string | null;
  note: string | null;
  createdAt: string;
};

export type LibraryCard = {
  id: string;
  audioClipId: string | null;
  type: CardType;
  lemma: string | null;
  reading: string | null;
  pattern: string | null;
  text: string | null;
  meaningZh: string | null;
  notes: string | null;
  tags: string[];
  createdAt: string;
  lookupCount: number;
  contexts: LibraryContext[];
};
