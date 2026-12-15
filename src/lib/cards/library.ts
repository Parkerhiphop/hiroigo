import type { CardSourceFilter } from "@/lib/cards/search";
import type { JlptLevel } from "@/lib/cards/tags";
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
  /** User tags, without `anki` and Anki deck names. */
  tags: string[];
  jlptLevel: JlptLevel | null;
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
