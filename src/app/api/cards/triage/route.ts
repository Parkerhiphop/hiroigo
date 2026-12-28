import type { NextRequest } from "next/server";

import { listTriageCards } from "@/lib/cards/queries";
import { CARD_PAGE_SIZE, parseCardSearch } from "@/lib/cards/search";
import { parseTriageCursor } from "@/lib/cards/triage-cursor";
import { submitTriage } from "@/lib/review/triage-actions";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const createdAt = params.get("after");
  const id = params.get("afterId");
  const cursor = parseTriageCursor({ createdAt, id });
  const first = params.get("first") === "1";
  const limit = Number(params.get("limit") ?? CARD_PAGE_SIZE);
  if (
    ((createdAt !== null || id !== null || !first) && !cursor) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > CARD_PAGE_SIZE
  )
    return new Response(null, { status: 400 });

  const supabase = await createClient();
  if (!(await getUserId(supabase))) return new Response(null, { status: 401 });
  try {
    const search = parseCardSearch(Object.fromEntries(params));
    const page = await listTriageCards(supabase, search, cursor, first, limit);
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}

// The triage queue sends independently of Next's shared Server Action dispatcher.
export async function POST(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const input: unknown = await request.json().catch(() => null);
  return Response.json(await submitTriage(input));
}
