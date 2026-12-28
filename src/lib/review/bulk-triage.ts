export const TRIAGE_BATCH_SIZE = 20;

export type TriageCardResult =
  | { cardId: string; status: "applied"; logId: string; due: string }
  | { cardId: string; status: "skipped" }
  | { cardId: string; status: "failed"; message: string };

export async function runTriageChunks<T>(
  ids: readonly string[],
  send: (ids: string[]) => Promise<T | null>,
) {
  const results: (T | null)[] = [];
  for (let start = 0; start < ids.length; start += TRIAGE_BATCH_SIZE) {
    try {
      results.push(await send(ids.slice(start, start + TRIAGE_BATCH_SIZE)));
    } catch {
      results.push(null);
    }
  }
  return results;
}
