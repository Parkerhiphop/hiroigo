import { IPADIC_DICTIONARY_URL } from "./dictionary.ts";
import type { Morpheme, Tokenizer } from "@/lib/tokenize/types";

const DICTIONARY_NAME = "ipadic";

export class TokenizerCoverageError extends Error {
  constructor() {
    super("Tokenizer did not cover the sentence.");
    this.name = "TokenizerCoverageError";
  }
}

type LinderaToken = {
  surface?: string;
  details?: string[];
};

type DictionaryFiles = {
  metadata: Uint8Array;
  dictTrie: Uint8Array;
  dictValsIdx: Uint8Array;
  dictVals: Uint8Array;
  dictWordsIdx: Uint8Array;
  dictWords: Uint8Array;
  matrixMtx: Uint8Array;
  charDef: Uint8Array;
  unk: Uint8Array;
};

/** Map Lindera's IPADIC details. An unknown base form (`*`) keeps the surface. */
export function morphemesFromLinderaTokens(
  text: string,
  tokens: readonly LinderaToken[],
): Morpheme[] {
  let cursor = 0;
  return tokens.flatMap((token) => {
    const surface = token.surface ?? "";
    if (!surface) return [];
    const found = text.indexOf(surface, cursor);
    const start = found >= 0 ? found : cursor;
    const end = start + surface.length;
    cursor = end;
    const details = token.details ?? [];
    const base = details[6];
    const reading = details[7];
    const pos = [details[0], details[1]].filter((part) => part && part !== "*").join(",");
    return [
      {
        surface,
        lemma: !base || base === "*" ? surface : base,
        reading: !reading || reading === "*" ? "" : reading,
        partOfSpeech: pos || "未知",
        start,
        end,
      },
    ];
  });
}

let loading: Promise<Tokenizer> | null = null;

/** Browser tokenizer. The dictionary is downloaded once and kept in OPFS. */
export function loadLinderaTokenizer(): Promise<Tokenizer> {
  loading ??= buildLinderaTokenizer().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

async function buildLinderaTokenizer(): Promise<Tokenizer> {
  const lindera = await import("lindera-wasm");
  const opfs = await import("lindera-wasm/opfs");
  await lindera.default();
  if (!(await opfs.hasDictionary(DICTIONARY_NAME))) {
    await opfs.downloadDictionary(IPADIC_DICTIONARY_URL, DICTIONARY_NAME);
  }
  const files = await opfs.loadDictionaryFiles(DICTIONARY_NAME);
  return tokenizerFromFiles(lindera, files);
}

export async function tokenizerFromBytes(
  lindera: typeof import("lindera-wasm"),
  files: DictionaryFiles,
): Promise<Tokenizer> {
  await lindera.default();
  return tokenizerFromFiles(lindera, files);
}

function tokenizerFromFiles(
  lindera: typeof import("lindera-wasm"),
  files: DictionaryFiles,
): Tokenizer {
  const dictionary = lindera.loadDictionaryFromBytes(
    files.metadata,
    files.dictTrie,
    files.dictValsIdx,
    files.dictVals,
    files.dictWordsIdx,
    files.dictWords,
    files.matrixMtx,
    files.charDef,
    files.unk,
  );
  const tokenizer = new lindera.Tokenizer(dictionary);
  return {
    async tokenize(text: string) {
      const tokens: LinderaToken[] = tokenizer.tokenize(text);
      const morphemes = morphemesFromLinderaTokens(text, tokens);
      if (morphemes.map((token) => token.surface).join("") !== text) {
        throw new TokenizerCoverageError();
      }
      return morphemes;
    },
  };
}
