import type { HistorySaveResult } from "./save-history-actions";

type BatchResult = { saved: number; skipped: number };

export async function runBatchSave(
  ids: readonly string[],
  save: (id: string) => Promise<HistorySaveResult["status"]>,
  stopped: () => boolean,
  progress: (completed: number) => void,
): Promise<BatchResult> {
  const result = { saved: 0, skipped: 0 };
  for (const id of ids) {
    if (stopped()) break;
    try {
      const status = await save(id);
      if (status === "added" || status === "duplicate") result.saved++;
      else result.skipped++;
    } catch {
      result.skipped++;
    }
    progress(result.saved + result.skipped);
  }
  return result;
}

export function batchResultText({ saved, skipped }: BatchResult) {
  return `已收藏 ${saved} 個。${skipped} 個要自己選：有多個意思或字典查不到。`;
}
