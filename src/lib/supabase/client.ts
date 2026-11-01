import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/supabase/database.types";
import { requirePublicSupabaseEnv } from "@/lib/supabase/env";

/**
 * Passkeys are on by default in `@supabase/supabase-js` 2.118+, and this flag
 * is ignored there. It stays so a pin back to 2.105–2.117 (which required the
 * opt-in) still compiles. GoTrue only accepts the ceremony when
 * `[auth.passkey] enabled = true`.
 */
const browserAuthOptions = {
  auth: {
    experimental: { passkey: true },
  },
} as const;

export function createClient() {
  const { url, key } = requirePublicSupabaseEnv();
  return createBrowserClient<Database>(url, key, browserAuthOptions);
}
