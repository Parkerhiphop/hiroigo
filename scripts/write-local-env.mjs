import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
  encoding: "utf8",
});

const values = new Map();
for (const line of output.split("\n")) {
  const match = /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim());
  if (match?.[1] && match[2] !== undefined) values.set(match[1], match[2]);
}

const url = values.get("API_URL");
const key = values.get("PUBLISHABLE_KEY") || values.get("ANON_KEY");

if (!url || !key) {
  console.error("supabase status did not include API_URL and a publishable or anon key.");
  console.error(output);
  process.exit(1);
}

writeFileSync(
  ".env.local",
  `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\n`,
);
console.log("Wrote .env.local from supabase status.");
