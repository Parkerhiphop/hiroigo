import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

import { loadBuildPublicSupabase } from "./scripts/public-supabase-env.mjs";

export default defineConfig(({ mode }) => {
  // vinext replaces process.env.NEXT_PUBLIC_* while compiling. Do this before
  // its config hook runs. An existing env or dotenv value wins; otherwise the
  // public values in wrangler.jsonc are the source.
  const pub = loadBuildPublicSupabase({
    root: process.cwd(),
    env: process.env,
    mode,
  });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = pub.url;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = pub.key;
  }

  return {
    optimizeDeps: {
      exclude: ["lindera-wasm"],
    },
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: {
          name: "rsc",
          childEnvironments: ["ssr"],
        },
      }),
    ],
  };
});
