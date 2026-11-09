const OPENERS: Record<string, string> = {
  "「": "」",
  "『": "』",
  "“": "”",
  "‘": "’",
};

const BOUNDARY = new Set(["。", "！", "？", "!", "?"]);

/**
 * Split a script into speakable sentences.
 * Boundaries are 。！？!? and newlines. Punctuation inside 「」『』“”‘’ or
 * straight double quotes stays with that sentence, so a quoted question does
 * not become its own line and a closing quote is not left behind.
 */
export function splitSentences(input: string): string[] {
  const out: string[] = [];
  const stack: string[] = [];
  let buffer = "";
  const chars = Array.from(input);

  const flush = () => {
    const trimmed = buffer.replace(/\n+/g, "").trim();
    buffer = "";
    if (trimmed && /[\p{L}\p{N}]/u.test(trimmed)) out.push(trimmed);
  };

  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    if (!char || char === "\r") continue;

    const quote = quoteAction(stack, char);
    if (quote === "open") {
      stack.push(OPENERS[char] ?? '"');
      buffer += char;
      continue;
    }
    if (quote === "close") {
      stack.pop();
      buffer += char;
      continue;
    }

    if (char === "\n") {
      if (stack.length === 0) flush();
      else buffer += char;
      continue;
    }

    buffer += char;
    if (stack.length === 0 && BOUNDARY.has(char)) {
      while (index + 1 < chars.length) {
        const next = chars[index + 1];
        if (!next || !BOUNDARY.has(next)) break;
        index += 1;
        buffer += next;
      }
      flush();
    }
  }

  flush();
  return out;
}

function quoteAction(stack: readonly string[], char: string): "open" | "close" | null {
  const expected = stack.at(-1);
  if (char === '"') {
    return expected === '"' ? "close" : "open";
  }
  if (expected && char === expected) return "close";
  if (char in OPENERS) return "open";
  return null;
}
