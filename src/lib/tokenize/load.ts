"use client";

import { fakeTokenizer } from "@/lib/tokenize/fake";
import type { Tokenizer } from "@/lib/tokenize/types";

export type TokenizerMode = "fake" | "lindera" | "fail";

/** Playwright sets the public flag. A query can still force the real tokenizer. */
export function tokenizerMode(search = ""): TokenizerMode {
  const param = new URLSearchParams(search).get("tokenizer");
  const fake = process.env.NEXT_PUBLIC_TOKENIZER === "fake";
  if (param === "fail" && fake) return "fail";
  if (param === "lindera") return "lindera";
  return fake ? "fake" : "lindera";
}

export async function loadTokenizer(search = ""): Promise<Tokenizer> {
  const mode = tokenizerMode(search);
  if (mode === "fail") throw new Error("tokenizer disabled for the test");
  if (mode === "fake") return fakeTokenizer;
  const { loadLinderaTokenizer } = await import("@/lib/tokenize/lindera");
  return loadLinderaTokenizer();
}
