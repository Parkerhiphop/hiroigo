import path from "node:path";

import {
  collectJavaScript,
  loadBuildPublicSupabase,
  missingBuiltSupabaseConfig,
} from "./public-supabase-env.mjs";

const clientDir = path.join(process.cwd(), "dist", "client");
const expected = loadBuildPublicSupabase({
  root: process.cwd(),
  env: process.env,
  mode: "production",
});
const missing = missingBuiltSupabaseConfig(collectJavaScript(clientDir), expected);

if (missing.length > 0) {
  console.error(
    `Built client bundle is missing the public Supabase config (${missing.join(", ")}).`,
  );
  console.error(
    "vinext inlines NEXT_PUBLIC_* at build time. wrangler.jsonc vars are runtime-only and do not reach the browser bundle.",
  );
  console.error(`Expected ${expected.url} in ${clientDir}.`);
  process.exit(1);
}

console.log("Client bundle contains the public Supabase URL and publishable key.");
