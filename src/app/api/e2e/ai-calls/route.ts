import {
  fakeAnalyzeCallCount,
  fakeAnalyzeInputs,
  resetFakeAnalyzeCalls,
} from "@/lib/ai/fake";
import { isFakeAiEnabled } from "@/lib/ai/env";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export async function GET(request: Request) {
  if (!isFakeAiEnabled()) return new Response(null, { status: 404 });
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return Response.json({ calls: 0, inputs: [] });
  const url = new URL(request.url);
  if (url.searchParams.get("reset") === "1") resetFakeAnalyzeCalls(userId);
  return Response.json({
    calls: fakeAnalyzeCallCount(userId),
    inputs: fakeAnalyzeInputs(userId),
  });
}
