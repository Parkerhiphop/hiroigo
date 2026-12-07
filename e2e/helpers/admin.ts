import { execFileSync } from "node:child_process";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function adminClient(): SupabaseClient {
  const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    encoding: "utf8",
  });
  const values = new Map<string, string>();
  for (const line of output.split("\n")) {
    const match = /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim());
    if (match?.[1] && match[2]) values.set(match[1], match[2]);
  }
  const url = values.get("API_URL");
  const key = values.get("SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("local supabase status is missing the API URL or service role key");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function userIdByEmail(email: string): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (error) throw new Error("could not list local users");
  const user = data.users.find(
    (item) => item.email?.toLowerCase() === email.toLowerCase(),
  );
  if (!user) throw new Error("signed-in user was not found");
  return user.id;
}
