import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import init, { Tokenizer, loadDictionaryFromBytes } from "lindera-wasm";
import { describe, expect, test } from "vitest";

import { dictionaryBaseForm } from "@/lib/dictionary/lookup";
import { matchSentence } from "@/lib/analyze/match";
import { IPADIC_ZIP_BYTES } from "@/lib/tokenize/dictionary";
import { morphemesFromLinderaTokens } from "@/lib/tokenize/lindera";

function dictionaryDir(): string {
  const zip = path.join(process.cwd(), "public/dictionaries/lindera-ipadic-7.3.0.zip");
  const dir = mkdtempSync(path.join(tmpdir(), "hiroigo-ipadic-"));
  execFileSync("python3", [
    "-c",
    "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])",
    zip,
    dir,
  ]);
  return path.join(dir, "lindera-ipadic");
}

describe("lindera-wasm IPADIC", () => {
  test("tokenizes the acceptance sentence and the grammar span still matches", async () => {
    const zip = "public/dictionaries/lindera-ipadic-7.3.0.zip";
    expect(statSync(zip).size).toBe(IPADIC_ZIP_BYTES);
    const wasm = readFileSync("node_modules/lindera-wasm/lindera_wasm_bg.wasm");
    await init({ module_or_path: wasm });
    const dir = dictionaryDir();
    const bytes = (name: string) => readFileSync(`${dir}/${name}`);
    const dictionary = loadDictionaryFromBytes(
      bytes("metadata.json"),
      bytes("dict.trie"),
      bytes("dict.valsidx"),
      bytes("dict.vals"),
      bytes("dict.wordsidx"),
      bytes("dict.words"),
      bytes("matrix.mtx"),
      bytes("char_def.bin"),
      bytes("unk.bin"),
    );
    const text = "試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。";
    const tokenizer = new Tokenizer(dictionary);
    const raw = tokenizer.tokenize(text) as {
      surface: string;
      details: string[];
    }[];
    const tokens = morphemesFromLinderaTokens(text, raw);
    const conjugated = "食べた";
    expect(
      dictionaryBaseForm(
        conjugated,
        morphemesFromLinderaTokens(conjugated, tokenizer.tokenize(conjugated)),
      ),
    ).toBe("食べる");
    expect(tokens.map((token) => token.surface).join("")).toBe(text);
    expect(tokens.find((token) => token.surface === "試験")?.lemma).toBe("試験");
    expect(tokens.find((token) => token.surface === "諦める")?.lemma).toBe("諦める");
    expect(tokens.find((token) => token.surface === "いか")?.lemma).toBe("いく");
    const result = matchSentence(tokens, [
      {
        id: "exam",
        type: "vocab",
        lemma: "試験",
        reading: "しけん",
        pattern: null,
        meaningZh: "考試",
        lookupCount: 0,
      },
      {
        id: "give-up",
        type: "vocab",
        lemma: "諦める",
        reading: "あきらめる",
        pattern: null,
        meaningZh: "放棄",
        lookupCount: 0,
      },
      {
        id: "wake",
        type: "grammar",
        lemma: null,
        reading: null,
        pattern: "〜わけにはいかない",
        meaningZh: "不能…",
        lookupCount: 0,
      },
    ]);
    expect(result.matches.map((match) => match.headline)).toEqual([
      "試験",
      "諦める",
      "〜わけにはいかない",
    ]);
    expect(result.unmatched.map((span) => span.surface)).toEqual([
      "ぐだぐだしてる",
      "場合",
    ]);
  });
});
