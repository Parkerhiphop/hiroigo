import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/lib/supabase/database.types";
import { requirePublicSupabaseEnv } from "@/lib/supabase/env";

/**
 * Request-scoped server client. Do not cache the returned client across
 * requests: the cookie store belongs to the current request. Workers isolates
 * reuse the module scope between requests, so a global Supabase client would
 * leak one user's cookies into the next request.
 */
export async function createClient() {
  // Touch the cookie store first so a prerender postpones instead of throwing
  // on missing env while generating the static shell.
  const cookieStore = await cookies();
  const { url, key } = requirePublicSupabaseEnv();

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot set cookies. src/proxy.ts refreshes them.
        }
      },
    },
  });
}
