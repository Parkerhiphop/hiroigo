"use server";

import { z } from "zod";

import { readLookupHistory } from "@/lib/lookup/history";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const requestSchema = z.object({
  kind: z.enum(["all", "input", "vocab", "grammar", "unsaved"]),
  cursor: z.object({
    lastLookedUpAt: z.iso.datetime({ offset: true }),
    id: z.guid(),
  }),
});

export async function loadMoreLookupHistory(request: unknown) {
  const parsed = requestSchema.safeParse(request);
  if (!parsed.success) return null;
  const supabase = await createClient();
  if (!(await getUserId(supabase))) return null;
  return readLookupHistory(supabase, parsed.data.kind, parsed.data.cursor);
}
