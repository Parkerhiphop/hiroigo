import { describe, expect, test } from "vitest";

import {
  browserOrigin,
  hasSupabaseAuthCookie,
  isE2EShellPreviewEnabled,
  proxyDecision,
  safeNextPath,
} from "@/lib/auth/paths";

describe("proxyDecision", () => {
  test("sends an anonymous visitor from the app to sign-in", () => {
    expect(
      proxyDecision({ pathname: "/", hasUser: false, e2eShellPreview: false }),
    ).toEqual({ type: "redirect", pathname: "/sign-in" });
    expect(
      proxyDecision({
        pathname: "/review",
        hasUser: false,
        e2eShellPreview: false,
      }),
    ).toEqual({ type: "redirect", pathname: "/sign-in" });
  });

  test("leaves the auth routes and a signed-in app request alone", () => {
    expect(
      proxyDecision({
        pathname: "/sign-in",
        hasUser: false,
        e2eShellPreview: false,
      }),
    ).toEqual({ type: "next" });
    expect(
      proxyDecision({
        pathname: "/auth/callback",
        hasUser: false,
        e2eShellPreview: false,
      }),
    ).toEqual({ type: "next" });
    expect(
      proxyDecision({ pathname: "/settings", hasUser: true, e2eShellPreview: false }),
    ).toEqual({ type: "next" });
  });

  test("sends a signed-in visitor away from the sign-in page", () => {
    expect(
      proxyDecision({ pathname: "/sign-in", hasUser: true, e2eShellPreview: false }),
    ).toEqual({ type: "redirect", pathname: "/" });
  });

  test("hides the e2e shell unless the preview flag is on outside production", () => {
    expect(
      proxyDecision({
        pathname: "/e2e/shell",
        hasUser: true,
        e2eShellPreview: false,
      }),
    ).toEqual({ type: "not_found" });
    expect(
      proxyDecision({
        pathname: "/e2e/shell",
        hasUser: false,
        e2eShellPreview: true,
      }),
    ).toEqual({ type: "next" });
  });
});

describe("isE2EShellPreviewEnabled", () => {
  test("requires the flag and a non-production runtime", () => {
    expect(
      isE2EShellPreviewEnabled({ e2eShellPreview: "1", nodeEnv: "development" }),
    ).toBe(true);
    expect(
      isE2EShellPreviewEnabled({ e2eShellPreview: "1", nodeEnv: "production" }),
    ).toBe(false);
    expect(
      isE2EShellPreviewEnabled({ e2eShellPreview: "0", nodeEnv: "development" }),
    ).toBe(false);
  });
});

describe("browserOrigin", () => {
  test("replaces the 0.0.0.0 bind address with the host the browser used", () => {
    expect(
      browserOrigin({
        origin: "http://0.0.0.0:3847",
        host: "127.0.0.1:3847",
        forwardedProto: null,
      }),
    ).toBe("http://127.0.0.1:3847");
  });

  test("leaves a real origin alone", () => {
    expect(
      browserOrigin({
        origin: "https://nihongo.example",
        host: "evil.example",
        forwardedProto: "http",
      }),
    ).toBe("https://nihongo.example");
  });
});

describe("safeNextPath", () => {
  test("keeps a relative path and rejects open redirects", () => {
    expect(safeNextPath("/review")).toBe("/review");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil")).toBe("/");
  });
});

describe("hasSupabaseAuthCookie", () => {
  test("matches the session cookie and its chunks", () => {
    expect(hasSupabaseAuthCookie(["sb-nihongo-auth-token"])).toBe(true);
    expect(hasSupabaseAuthCookie(["sb-nihongo-auth-token.0"])).toBe(true);
    expect(hasSupabaseAuthCookie(["other", "theme"])).toBe(false);
  });
});
