import { existsSync, readFileSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

const port = 3847;
const baseURL = `http://127.0.0.1:${port}`;

function localEnv(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  if (!existsSync(".env.local")) return undefined;
  const line = readFileSync(".env.local", "utf8")
    .split("\n")
    .find((entry) => entry.startsWith(`${name}=`));
  return line?.slice(name.length + 1);
}

export default defineConfig({
  testDir: "e2e",
  testIgnore: "workers-preview.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      E2E_SHELL_PREVIEW: "1",
      E2E_AI_FAKE: "1",
      NEXT_PUBLIC_TOKENIZER: "fake",
      TTS_ALLOW_FAKE: "1",
      GEMINI_API_KEY: "",
      GOOGLE_TTS_ACCESS_TOKEN: "",
      GOOGLE_TTS_API_KEY: "",
      // A sentinel that must never reach the browser (R1.6 acceptance 12).
      GOOGLE_TRANSLATE_API_KEY: "e2e-translate-key-sentinel",
      TTS_PROVIDER: "",
      NEXT_PUBLIC_SUPABASE_URL:
        localEnv("NEXT_PUBLIC_SUPABASE_URL") ?? "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
        localEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
        "sb_publishable_ci_placeholder",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
