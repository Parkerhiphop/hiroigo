export type SupabasePublicEnv = {
  url: string;
  key: string;
};

// vinext inlines these from process.env at build time. Wrangler runtime vars
// never reach the browser. Production builds copy wrangler.jsonc into the
// environment first (scripts/public-supabase-env.mjs). Local .env* still wins.

export function getPublicSupabaseEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function requirePublicSupabaseEnv(): SupabasePublicEnv {
  const env = getPublicSupabaseEnv();
  if (!env) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local and run pnpm env:local after supabase start.",
    );
  }
  return env;
}
