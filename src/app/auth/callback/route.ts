import { NextResponse, type NextRequest } from "next/server";

import { browserOrigin, safeNextPath } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/server";
import { recordSignInActivity } from "@/lib/supabase/session";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = browserOrigin({
    origin: url.origin,
    host: request.headers.get("host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
  });
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/sign-in?error=auth_callback", origin));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/sign-in?error=auth_callback", origin));
  }

  await recordSignInActivity(supabase);
  return NextResponse.redirect(new URL(next, origin));
}
