import { z } from "zod";

const form = z.object({ text: z.string(), common: z.boolean() });
const word = z.object({
  id: z.coerce.number().int().positive(),
  kanji: z.array(form),
  kana: z.array(form),
  sense: z.array(
    z.object({
      partOfSpeech: z.array(z.string()),
      gloss: z.array(z.object({ lang: z.string(), text: z.string() })),
    }),
  ),
});

function trimmed(values: string[]) {
  return [...new Set(values.map((text) => text.trim()).filter(Boolean))];
}

export function transformDictionary(document: unknown) {
  const { words } = z.object({ words: z.array(z.unknown()).min(1) }).parse(document);
  return words.map((value) => {
    const { id, kanji, kana, sense } = word.parse(value);
    const readings = trimmed(kana.map(({ text }) => text));
    const senses = sense.slice(0, 3).map(({ partOfSpeech, gloss }) => ({
      pos: trimmed(partOfSpeech),
      gloss: trimmed(
        gloss.filter(({ lang }) => lang === "eng").map(({ text }) => text),
      ).slice(0, 3),
    }));
    if (!readings.length || !senses[0]?.gloss.length) {
      throw new Error(`Dictionary entry ${id} is missing a reading or English gloss.`);
    }
    return {
      jmdict_seq: id,
      kanji: trimmed(kanji.map(({ text }) => text)),
      kana: readings,
      common: [...kanji, ...kana].some((item) => item.common && item.text.trim()),
      senses,
    };
  });
}
