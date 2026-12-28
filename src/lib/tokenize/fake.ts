import type { Morpheme, Tokenizer } from "@/lib/tokenize/types";

type Entry = {
  surface: string;
  lemma: string;
  partOfSpeech: string;
  reading: string;
};

/**
 * Longest-match stand-in for IPADIC. The acceptance sentence splits the same
 * way lindera-wasm 7.3.0 does, including the unknown chunk ぐだぐだしてる.
 */
const ENTRIES: readonly Entry[] = [
  {
    surface: "諦める",
    lemma: "諦める",
    partOfSpeech: "動詞,自立",
    reading: "アキラメル",
  },
  // R1.6: a synthetic kanji word that stays a miss with a full JMdict import.
  {
    surface: "霞鯨縫",
    lemma: "霞鯨縫",
    partOfSpeech: "名詞,一般",
    reading: "カスミクジラヌイ",
  },
  {
    surface: "伝染病",
    lemma: "伝染病",
    partOfSpeech: "名詞,一般",
    reading: "デンセンビョウ",
  },
  // R8: the flight sentences exercise homographs and surface readings.
  { surface: "明日", lemma: "明日", partOfSpeech: "名詞,副詞可能", reading: "アシタ" },
  {
    surface: "振り替える",
    lemma: "振り替える",
    partOfSpeech: "動詞,自立",
    reading: "フリカエル",
  },
  { surface: "便", lemma: "便", partOfSpeech: "名詞,一般", reading: "ビン" },
  {
    surface: "振り替え",
    lemma: "振り替える",
    partOfSpeech: "動詞,自立",
    reading: "フリカエ",
  },
  {
    surface: "てもらいました",
    lemma: "てもらいました",
    partOfSpeech: "助動詞",
    reading: "テモライマシタ",
  },
  { surface: "台風", lemma: "台風", partOfSpeech: "名詞,一般", reading: "タイフウ" },
  { surface: "飛行機", lemma: "飛行機", partOfSpeech: "名詞,一般", reading: "ヒコウキ" },
  { surface: "欠航", lemma: "欠航", partOfSpeech: "名詞,サ変接続", reading: "ケッコウ" },
  { surface: "なり", lemma: "なる", partOfSpeech: "動詞,自立", reading: "ナリ" },
  { surface: "ました", lemma: "ます", partOfSpeech: "助動詞", reading: "マシタ" },
  { surface: "試験", lemma: "試験", partOfSpeech: "名詞,サ変接続", reading: "シケン" },
  { surface: "場合", lemma: "場合", partOfSpeech: "名詞,副詞可能", reading: "バアイ" },
  { surface: "今さら", lemma: "今さら", partOfSpeech: "副詞,一般", reading: "イマサラ" },
  { surface: "断る", lemma: "断る", partOfSpeech: "動詞,自立", reading: "コトワル" },
  { surface: "わけ", lemma: "わけ", partOfSpeech: "名詞,非自立", reading: "ワケ" },
  { surface: "いか", lemma: "いく", partOfSpeech: "動詞,自立", reading: "イカ" },
  { surface: "いき", lemma: "いく", partOfSpeech: "動詞,自立", reading: "イキ" },
  { surface: "ない", lemma: "ない", partOfSpeech: "助動詞", reading: "ナイ" },
  { surface: "ませ", lemma: "ます", partOfSpeech: "助動詞", reading: "マセ" },
  { surface: "じゃ", lemma: "じゃ", partOfSpeech: "助詞,副助詞", reading: "ジャ" },
  { surface: "から", lemma: "から", partOfSpeech: "助詞,格助詞", reading: "カラ" },
  { surface: "まで", lemma: "まで", partOfSpeech: "助詞,副助詞", reading: "マデ" },
  { surface: "って", lemma: "って", partOfSpeech: "助詞,副助詞", reading: "ッテ" },
  { surface: "を", lemma: "を", partOfSpeech: "助詞,格助詞", reading: "ヲ" },
  { surface: "に", lemma: "に", partOfSpeech: "助詞,格助詞", reading: "ニ" },
  { surface: "は", lemma: "は", partOfSpeech: "助詞,係助詞", reading: "ハ" },
  { surface: "が", lemma: "が", partOfSpeech: "助詞,格助詞", reading: "ガ" },
  { surface: "も", lemma: "も", partOfSpeech: "助詞,係助詞", reading: "モ" },
  { surface: "の", lemma: "の", partOfSpeech: "助詞,連体化", reading: "ノ" },
  { surface: "と", lemma: "と", partOfSpeech: "助詞,並立助詞", reading: "ト" },
  { surface: "で", lemma: "で", partOfSpeech: "助詞,格助詞", reading: "デ" },
  { surface: "へ", lemma: "へ", partOfSpeech: "助詞,格助詞", reading: "ヘ" },
  { surface: "や", lemma: "や", partOfSpeech: "助詞,並立助詞", reading: "ヤ" },
  { surface: "ん", lemma: "ん", partOfSpeech: "助動詞", reading: "ン" },
  { surface: "。", lemma: "。", partOfSpeech: "記号,句点", reading: "。" },
  { surface: "、", lemma: "、", partOfSpeech: "記号,読点", reading: "、" },
  ...["，", ",", "／", "/"].map((surface) => ({
    surface,
    lemma: surface,
    partOfSpeech: "記号,一般",
    reading: "",
  })),
  { surface: "！", lemma: "！", partOfSpeech: "記号,一般", reading: "" },
  { surface: "？", lemma: "？", partOfSpeech: "記号,一般", reading: "" },
  { surface: "!", lemma: "!", partOfSpeech: "記号,一般", reading: "" },
  { surface: "?", lemma: "?", partOfSpeech: "記号,一般", reading: "" },
].sort((a, b) => b.surface.length - a.surface.length);

export const fakeTokenizer: Tokenizer = {
  async tokenize(text: string) {
    return tokenizeWithLexicon(text);
  },
};

export function tokenizeWithLexicon(text: string): Morpheme[] {
  if (text === "食べた" || text === "走った")
    return [
      {
        surface: text.slice(0, 2),
        lemma: text === "食べた" ? "食べる" : "走る",
        partOfSpeech: "動詞,自立",
        reading: text === "食べた" ? "タベ" : "ハシッ",
        start: 0,
        end: 2,
      },
      {
        surface: "た",
        lemma: "た",
        partOfSpeech: "助動詞",
        reading: "タ",
        start: 2,
        end: 3,
      },
    ];

  const tokens: Morpheme[] = [];
  let index = 0;
  while (index < text.length) {
    const entry = ENTRIES.find((item) => text.startsWith(item.surface, index));
    if (entry) {
      const start = index;
      index += entry.surface.length;
      tokens.push({ ...entry, start, end: index });
      continue;
    }
    const character = text[index] ?? "";
    if (/\s/u.test(character)) {
      const start = index;
      index += 1;
      tokens.push({
        surface: character,
        lemma: character,
        reading: "",
        partOfSpeech: "空白",
        start,
        end: index,
      });
      continue;
    }
    const start = index;
    index += 1;
    while (
      index < text.length &&
      !matchesEntry(text, index) &&
      !/\s/u.test(text[index] ?? "")
    ) {
      index += 1;
    }
    const surface = text.slice(start, index);
    tokens.push({
      surface,
      lemma: surface,
      reading: "",
      partOfSpeech: "名詞,一般",
      start,
      end: index,
    });
  }
  return tokens;
}

function matchesEntry(text: string, index: number): boolean {
  return ENTRIES.some((entry) => text.startsWith(entry.surface, index));
}
