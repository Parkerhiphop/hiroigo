export type TtsPlan = {
  sentences: number;
  totalChars: number;
  pendingSentences: number;
  pendingChars: number;
  pendingIndexes: number[];
  usedChars: number;
  cap: number;
  remainingChars: number;
  usageKnown: boolean;
  canGenerate: boolean;
};

export function buildTtsPlan(input: {
  items: { hash: string; chars: number }[];
  found: ReadonlySet<string>;
  used: number | null;
  cap: number;
  canGenerate: boolean;
}): TtsPlan {
  const pendingIndexes: number[] = [];
  let pendingChars = 0;
  let totalChars = 0;
  input.items.forEach((item, index) => {
    totalChars += item.chars;
    if (!item.hash || input.found.has(item.hash)) return;
    pendingIndexes.push(index);
    pendingChars += item.chars;
  });
  const usedChars = input.used ?? 0;
  return {
    sentences: input.items.length,
    totalChars,
    pendingSentences: pendingIndexes.length,
    pendingChars,
    pendingIndexes,
    usedChars,
    cap: input.cap,
    remainingChars: Math.max(0, input.cap - usedChars),
    usageKnown: input.used != null,
    canGenerate: input.canGenerate,
  };
}
