import type { CardSourceFilter } from "@/lib/cards/search";
import type { CardType } from "@/lib/cards/types";

export type CardSource = { value: CardSourceFilter; label: string };

export type LibraryCard = {
  id: string;
  type: CardType;
  front: string;
  reading: string | null;
  meaningZh: string | null;
  lookupCount: number;
  sources: CardSource[];
  due: string | null;
};

export type LibraryContext = {
  id: string;
  audio_clip_id: string | null;
  snippet: string;
  translation: string | null;
  note: string | null;
};

export type LibraryCardDetail = LibraryCard & {
  spoken: string;
  audioClipId: string | null;
  contexts: LibraryContext[];
  notes: string | null;
  reviewCount: number;
};
