/** One morpheme. Sentence matching uses the surface `reading`, which may be katakana or empty. */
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
