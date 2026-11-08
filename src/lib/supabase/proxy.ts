import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  browserOrigin,
  hasSupabaseAuthCookie,
  isE2EShellPreviewEnabled,
  proxyDecision,
  type ProxyDecision,
} from "@/lib/auth/paths";
import type { Database } from "@/lib/supabase/database.types";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

const CACHE_HEADERS = ["cache-control", "expires", "pragma"] as const;

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const e2eShellPreview = isE2EShellPreviewEnabled();
  const cookieNames = request.cookies.getAll().map((cookie) => cookie.name);

  if (!hasSupabaseAuthCookie(cookieNames)) {
    return applyDecision(
      request,
      proxyDecision({ pathname, hasUser: false, e2eShellPreview }),
      NextResponse.next({ request }),
    );
  }

  const env = getPublicSupabaseEnv();
  if (!env) {
    return applyDecision(
      request,
      proxyDecision({ pathname, hasUser: false, e2eShellPreview }),
      NextResponse.next({ request }),
    );
  }

  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient<Database>(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        for (const [key, value] of Object.entries(headers)) {
          supabaseResponse.headers.set(key, value);
        }
      },
    },
  });

  // Nothing may run between createServerClient and getClaims(). A missed
  // refresh here signs the user out on the next request.
  let hasUser = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    hasUser =
      !error && typeof data?.claims?.sub === "string" && data.claims.sub.length > 0;
  } catch {
    hasUser = false;
  }

  return applyDecision(
    request,
    proxyDecision({ pathname, hasUser, e2eShellPreview }),
    supabaseResponse,
  );
}

function applyDecision(
  request: NextRequest,
  decision: ProxyDecision,
  supabaseResponse: NextResponse,
) {
  if (decision.type === "next") return supabaseResponse;

  const response =
    decision.type === "not_found"
      ? new NextResponse("Not found", {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8" },
        })
      : NextResponse.redirect(redirectUrl(request, decision.pathname));

  copySessionHeaders(supabaseResponse, response);
  return response;
}

function redirectUrl(request: NextRequest, pathname: string) {
  const origin = browserOrigin({
    origin: request.nextUrl.origin,
    host: request.headers.get("host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
  });
  return new URL(pathname, origin);
}

function copySessionHeaders(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
  for (const header of CACHE_HEADERS) {
    const value = from.headers.get(header);
    if (value) to.headers.set(header, value);
  }
}
