import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { IPADIC_DICTIONARY_URL } from "./dictionary.ts";
import { tokenizerFromBytes } from "./lindera.ts";

export async function loadNodeLinderaTokenizer() {
  const lindera = await import("lindera-wasm");
  const require = createRequire(import.meta.url);
  const entry = pathToFileURL(require.resolve("lindera-wasm"));
  lindera.initSync({ module: readFileSync(new URL("./lindera_wasm_bg.wasm", entry)) });

  const archive = fileURLToPath(
    new URL(`../../../public${IPADIC_DICTIONARY_URL}`, import.meta.url),
  );
  const file = (name: string) =>
    execFileSync("unzip", ["-p", archive, `lindera-ipadic/${name}`], {
      maxBuffer: 40 << 20,
      stdio: ["ignore", "pipe", "ignore"],
    });

  return tokenizerFromBytes(lindera, {
    metadata: file("metadata.json"),
    dictTrie: file("dict.trie"),
    dictValsIdx: file("dict.valsidx"),
    dictVals: file("dict.vals"),
    dictWordsIdx: file("dict.wordsidx"),
    dictWords: file("dict.words"),
    matrixMtx: file("matrix.mtx"),
    charDef: file("char_def.bin"),
    unk: file("unk.bin"),
  });
}
