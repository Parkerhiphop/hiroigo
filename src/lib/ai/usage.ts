import "server-only";

import { costForUsage } from "@/lib/ai/gemini";
import type { AiProvider, AiUsage } from "@/lib/ai/provider";
import type { createClient } from "@/lib/supabase/server";

export async function logAnalyzeUsage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  usage: AiUsage | null,
  provider: Pick<AiProvider, "id" | "model">,
  kind: "analyze" | "translate" = "analyze",
): Promise<void> {
  const { error } = await supabase.from("usage_event").insert({
    user_id: userId,
    kind,
    provider: usage?.provider ?? provider.id,
    model: usage?.model ?? provider.model,
    input_tokens: usage?.inputTokens ?? 0,
    output_tokens: usage?.outputTokens ?? 0,
    est_cost: costForUsage(usage),
  });
  if (error) console.error("Failed to log AI usage:", error.message);
}
