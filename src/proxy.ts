import { type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Skip Next internals and files the PWA must be able to fetch without
     * an auth redirect: the service worker, the manifest, icons, and
     * the Android app association file (docs/android.md).
     */
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|\\.well-known/assetlinks\\.json$|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
