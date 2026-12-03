import { fakeAnalyzeCallCount, resetFakeAnalyzeCalls } from "@/lib/ai/fake";
import { isFakeAiEnabled } from "@/lib/ai/env";

export async function GET(request: Request) {
  if (!isFakeAiEnabled()) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  if (url.searchParams.get("reset") === "1") resetFakeAnalyzeCalls();
  return Response.json({ calls: fakeAnalyzeCallCount() });
}
