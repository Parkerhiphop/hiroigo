import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects() {
    return [
      { source: "/analyze", destination: "/", permanent: true },
      { source: "/assistant", destination: "/?mode=ja", permanent: true },
      { source: "/conversation", destination: "/?mode=chat", permanent: true },
      { source: "/read", destination: "/shadowing", permanent: true },
    ];
  },
  serverExternalPackages: ["lindera-wasm"],
  cacheComponents: true,
  partialPrefetching: true,
  // Playwright and the preview open the dev server on 127.0.0.1, which is a
  // different host from the bind address.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
