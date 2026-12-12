import { Readable } from "node:stream";

import { describe, expect, it, vi } from "vitest";

import {
  localUrl,
  productionConfig,
  redactDebug,
  runConfirmedProductionImport,
} from "./anki-import-production.ts";

const productionEnv = {
  HIROIGO_PROD_SUPABASE_URL: "https://project.example.test",
  HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY: "fake-service-role",
  HIROIGO_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  HIROIGO_R2_ACCESS_KEY_ID: "fake-access-id",
  HIROIGO_R2_SECRET_ACCESS_KEY: "fake-r2-secret",
};

describe("Anki import target", () => {
  it("reports only missing variable names", () => {
    expect(() =>
      productionConfig({
        HIROIGO_PROD_SUPABASE_URL: productionEnv.HIROIGO_PROD_SUPABASE_URL,
      }),
    ).toThrow(
      /^Missing environment variables: HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY, HIROIGO_R2_ACCOUNT_ID, HIROIGO_R2_ACCESS_KEY_ID, HIROIGO_R2_SECRET_ACCESS_KEY$/,
    );
  });

  it.each([
    "https://localhost:54321",
    "https://LOCALHOST.",
    "https://127.0.0.2",
    "https://[::1]",
    "https://[::ffff:127.0.0.1]",
    "https://192.168.1.20",
    "http://project.example.test",
    "https://key:secret@project.example.test",
  ])("rejects unsafe production URL %s", (url) => {
    expect(() =>
      productionConfig({ ...productionEnv, HIROIGO_PROD_SUPABASE_URL: url }),
    ).toThrow(/^HIROIGO_PROD_SUPABASE_URL must be a non-local HTTPS origin\.$/);
  });

  it("accepts the appropriate URL in each mode", () => {
    expect(productionConfig(productionEnv).url.origin).toBe(
      productionEnv.HIROIGO_PROD_SUPABASE_URL,
    );
    expect(localUrl("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(() => localUrl(productionEnv.HIROIGO_PROD_SUPABASE_URL)).toThrow(
      /local Supabase/,
    );
  });

  it("redacts every production variable value from debug output", () => {
    const values = Object.values(productionEnv);
    expect(redactDebug(values.join("\n"), productionEnv)).toBe(
      values.map(() => "[redacted]").join("\n"),
    );
  });
});

describe("production confirmation", () => {
  it.each(["", "\n", "Import\n", "import \n", "yes\n", "no\nimport\n"])(
    "aborts before writes on input %j",
    async (input) => {
      const plan = vi.fn();
      const write = vi.fn();
      await expect(
        runConfirmedProductionImport({
          plan,
          write,
          input: Readable.from([input]),
          prompt: vi.fn(),
        }),
      ).rejects.toThrow("Production import aborted.");
      expect(plan).toHaveBeenCalledOnce();
      expect(write).not.toHaveBeenCalled();
    },
  );

  it("waits for the plan and prompt before writing on exact confirmation", async () => {
    const events: string[] = [];
    await runConfirmedProductionImport({
      plan: async () => {
        events.push("plan");
      },
      prompt: () => {
        events.push("prompt");
      },
      input: Readable.from(["import\n"]),
      write: async () => {
        events.push("write");
      },
    });
    expect(events).toEqual(["plan", "prompt", "write"]);
  });

  it("prints the plan without prompting or writing on a dry run", async () => {
    const plan = vi.fn();
    const prompt = vi.fn();
    const write = vi.fn();
    await runConfirmedProductionImport({
      plan,
      prompt,
      write,
      input: Readable.from([]),
      dryRun: true,
    });
    expect(plan).toHaveBeenCalledOnce();
    expect(prompt).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
