import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

import { readFileSync } from "node:fs";

import {
  collectJavaScript,
  dotenvFilesForMode,
  loadBuildPublicSupabase,
  missingBuiltSupabaseConfig,
  parseDotenv,
  readWranglerPublicSupabase,
  resolveBuildPublicSupabase,
} from "./public-supabase-env.mjs";

const wranglerSource = `{
  // Public. Inlined into the client bundle at build time.
  "vars": {
    "NEXT_PUBLIC_SUPABASE_URL": "https://example.supabase.co",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test"
  }
}`;

const wrangler = {
  url: "https://example.supabase.co",
  key: "sb_publishable_test",
};

describe("readWranglerPublicSupabase", () => {
  test("reads the public vars out of jsonc comments", () => {
    expect(readWranglerPublicSupabase(wranglerSource)).toEqual(wrangler);
  });

  test("rejects a config that omits either value", () => {
    expect(() => readWranglerPublicSupabase(`{ "vars": {} }`)).toThrow(
      /wrangler\.jsonc vars/,
    );
  });

  test("reads the committed production values", () => {
    const pub = readWranglerPublicSupabase(readFileSync("wrangler.jsonc", "utf8"));
    expect(pub.url).toBe("https://qwmirkerbtnabxylqkqv.supabase.co");
    expect(pub.key.startsWith("sb_publishable_")).toBe(true);
  });
});

describe("resolveBuildPublicSupabase", () => {
  test("uses process.env ahead of dotenv files and wrangler.jsonc", () => {
    expect(
      resolveBuildPublicSupabase({
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://from-env.supabase.co",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "from-env",
        },
        layers: [
          {
            label: ".env.local",
            values: {
              NEXT_PUBLIC_SUPABASE_URL: "https://from-file.supabase.co",
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "from-file",
            },
          },
        ],
        wrangler,
      }),
    ).toEqual({
      url: "https://from-env.supabase.co",
      key: "from-env",
    });
  });

  test("uses the first dotenv layer that sets both, ahead of wrangler.jsonc", () => {
    expect(
      resolveBuildPublicSupabase({
        env: {},
        layers: [
          { label: ".env.production.local", values: {} },
          {
            label: ".env.local",
            values: parseDotenv(
              'NEXT_PUBLIC_SUPABASE_URL="https://from-file.supabase.co"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=from-file\n',
            ),
          },
        ],
        wrangler,
      }),
    ).toEqual({
      url: "https://from-file.supabase.co",
      key: "from-file",
    });
  });

  test("falls back to wrangler.jsonc when the build environment has neither value", () => {
    expect(
      resolveBuildPublicSupabase({
        env: {},
        layers: [{ label: ".env.local", values: {} }],
        wrangler,
      }),
    ).toEqual(wrangler);
  });

  test("lists production dotenv files in vinext order", () => {
    expect(dotenvFilesForMode("production")).toEqual([
      ".env.production.local",
      ".env.local",
      ".env.production",
      ".env",
    ]);
  });
});

describe("loadBuildPublicSupabase", () => {
  test("falls back to wrangler.jsonc when no env file sets the pair", () => {
    expect(
      loadBuildPublicSupabase({
        root: "/app",
        env: {},
        mode: "production",
        readFile: (filePath) => {
          if (filePath.endsWith("wrangler.jsonc")) return wranglerSource;
          const error = new Error("missing") as NodeJS.ErrnoException;
          error.code = "ENOENT";
          throw error;
        },
      }),
    ).toEqual(wrangler);
  });
});

describe("missingBuiltSupabaseConfig", () => {
  test("fails when the client JavaScript never received the public values", () => {
    const sources = [
      "function Ya(){let e={}.NEXT_PUBLIC_SUPABASE_URL,t={}.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;return!e||!t?null:{url:e,key:t}}",
    ];
    expect(missingBuiltSupabaseConfig(sources, wrangler)).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    ]);
  });

  test("passes when a client chunk contains both inlined values", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "hiroigo-client-"));
    mkdirSync(path.join(dir, "chunks"), { recursive: true });
    writeFileSync(
      path.join(dir, "chunks", "sign-in.js"),
      `url:"${wrangler.url}",key:"${wrangler.key}"`,
    );
    writeFileSync(path.join(dir, "notes.txt"), "not javascript");
    expect(missingBuiltSupabaseConfig(collectJavaScript(dir), wrangler)).toEqual([]);
  });

  test("fails when the client directory has no JavaScript", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "hiroigo-empty-"));
    expect(missingBuiltSupabaseConfig(collectJavaScript(dir), wrangler)).toEqual([
      "client JavaScript",
    ]);
  });
});
