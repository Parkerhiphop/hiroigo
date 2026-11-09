export const SIGN_IN_PATH = "/sign-in";

export function isE2EShellPreviewEnabled(
  env: { e2eShellPreview?: string; nodeEnv?: string } = {
    e2eShellPreview: process.env.E2E_SHELL_PREVIEW,
    nodeEnv: process.env.NODE_ENV,
  },
): boolean {
  return env.e2eShellPreview === "1" && env.nodeEnv !== "production";
}

export function isPublicPath(pathname: string): boolean {
  return pathname === SIGN_IN_PATH || pathname.startsWith("/auth/");
}

export function isE2EShellPath(pathname: string): boolean {
  return pathname === "/e2e/shell" || pathname.startsWith("/e2e/shell/");
}

/**
 * Auth cookies are named `sb-<project-ref>-auth-token`, sometimes chunked
 * as `sb-<project-ref>-auth-token.0`. The PKCE verifier uses a related name
 * and may match too; getClaims() then simply finds no session.
 */
/**
 * Next dev bound to 0.0.0.0 reports that address as the request origin, so a
 * redirect would drop the browser onto a different host and lose the session
 * cookie. Keep the host the browser actually used.
 */
export function browserOrigin(input: {
  origin: string;
  host: string | null;
  forwardedProto: string | null;
}): string {
  let parsed: URL;
  try {
    parsed = new URL(input.origin);
  } catch {
    return input.origin;
  }
  if (parsed.hostname !== "0.0.0.0") return input.origin;
  const host = input.host?.split(",")[0]?.trim();
  if (!host || host.startsWith("0.0.0.0")) return input.origin;
  const proto =
    input.forwardedProto?.split(",")[0]?.trim() || parsed.protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** Relative in-app paths only. Rejects protocol-relative and backslash tricks. */
export function safeNextPath(value: string | null): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return "/";
  }
  return value;
}

export function hasSupabaseAuthCookie(cookieNames: readonly string[]): boolean {
  return cookieNames.some(
    (name) => name.startsWith("sb-") && name.includes("-auth-token"),
  );
}

export type ProxyDecision =
  { type: "next" } | { type: "redirect"; pathname: string } | { type: "not_found" };

export function proxyDecision(input: {
  pathname: string;
  hasUser: boolean;
  e2eShellPreview: boolean;
}): ProxyDecision {
  const { pathname, hasUser, e2eShellPreview } = input;

  if (isE2EShellPath(pathname)) {
    return e2eShellPreview ? { type: "next" } : { type: "not_found" };
  }

  if (!hasUser && !isPublicPath(pathname)) {
    return { type: "redirect", pathname: SIGN_IN_PATH };
  }

  if (hasUser && pathname === SIGN_IN_PATH) {
    return { type: "redirect", pathname: "/" };
  }

  return { type: "next" };
}
