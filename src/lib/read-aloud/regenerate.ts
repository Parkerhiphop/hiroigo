import { splitSentences } from "@/lib/read-aloud/split-sentences";
import { engineMessage } from "@/lib/tts/engine-message";
import type { TtsPlan } from "@/lib/tts/plan";

export const READING_REGENERATE_STATUS = "正在為新的話稿產生語音…";

export type RegenerateOutcome = "ok" | "limited" | "unavailable" | "error";

/**
 * Cached sentences are absent from `pendingIndexes` and are not requested.
 * A plan that is already over the daily cap does not call the provider.
 */
export function regenerateDecision(plan: TtsPlan): RegenerateOutcome | "synthesize" {
  if (plan.pendingSentences === 0) return "ok";
  if (!plan.usageKnown || plan.pendingChars > plan.remainingChars) return "limited";
  if (!plan.canGenerate) return "unavailable";
  return "synthesize";
}

export function regenerateStatusMessage(outcome: RegenerateOutcome): string | null {
  if (outcome === "ok") return null;
  if (outcome === "limited")
    return engineMessage({ engine: "browser", reason: "limited" });
  if (outcome === "unavailable") {
    return engineMessage({ engine: "browser", reason: "unavailable" });
  }
  return engineMessage({ engine: "browser", reason: "error" });
}

export async function synthesizeChangedSentences(
  text: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RegenerateOutcome> {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return "ok";
  let plan: TtsPlan;
  try {
    const response = await fetchImpl("/api/tts/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ texts: sentences }),
      cache: "no-store",
    });
    if (!response.ok) return "error";
    plan = (await response.json()) as TtsPlan;
  } catch {
    return "error";
  }
  const decision = regenerateDecision(plan);
  if (decision !== "synthesize") return decision;
  for (const index of plan.pendingIndexes) {
    const sentence = sentences[index];
    if (!sentence) continue;
    try {
      const response = await fetchImpl("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: sentence, regenerate: false }),
        cache: "no-store",
      });
      if (response.status === 429) return "limited";
      if (response.status === 401 || response.status === 503) return "unavailable";
      if (!response.ok) return "error";
    } catch {
      return "error";
    }
  }
  return "ok";
}
