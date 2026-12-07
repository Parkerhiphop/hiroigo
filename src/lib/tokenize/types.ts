/** One morpheme. `reading` may be katakana or empty; sentence match ignores it. */
export type Morpheme = {
  surface: string;
  lemma: string;
  reading: string;
  partOfSpeech: string;
  start: number;
  end: number;
};

export type Tokenizer = {
  tokenize(text: string): Promise<Morpheme[]>;
};
