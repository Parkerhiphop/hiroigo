"use client";

import { useEffect } from "react";

import { createClient } from "@/lib/supabase/client";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

/**
 * A signed-in page load creates a browser client. That client reads the
 * cookie session and, when one exists, broadcasts SIGNED_IN to other tabs
 * of this browser. The waiting sign-in tab listens for that event.
 */
export function SessionBeacon() {
  useEffect(() => {
    if (!getPublicSupabaseEnv()) return;
    try {
      const supabase = createClient();
      void supabase.auth.getSession();
    } catch {
      // The shell can render before Supabase env exists. Nothing to broadcast.
    }
  }, []);
  return null;
}
