import { applyReviewSubmission } from "@/lib/review/apply";
import { reviewSubmissionSchema } from "@/lib/review/schema";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";
import { z } from "zod";

const bodySchema = z.object({
  logs: z.array(reviewSubmissionSchema).max(100),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "格式不對。" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: "格式不對。" }, { status: 400 });

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return Response.json({ error: "請先登入。" }, { status: 401 });

  const results: { id: string; ok: boolean; duplicate?: boolean; message?: string }[] =
    [];
  for (const log of parsed.data.logs) {
    const applied = await applyReviewSubmission(supabase, userId, log);
    if (!applied.ok) {
      results.push({ id: log.id, ok: false, message: applied.message });
      continue;
    }
    results.push({ id: log.id, ok: true, duplicate: applied.applied.duplicate });
  }
  return Response.json({ results });
}
