import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { openAudioBucket } from "./audio-bucket.ts";
import type { AudioBucket } from "./audio-object.ts";

const worker = vi.hoisted(() => ({
  env: {} as { AUDIO?: AudioBucket },
}));

vi.mock("cloudflare:workers", () => worker);

describe("openAudioBucket", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
  });

  afterEach(() => {
    delete worker.env.AUDIO;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  test("returns the Worker AUDIO binding", async () => {
    worker.env.AUDIO = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
    };

    expect(await openAudioBucket()).toBe(worker.env.AUDIO);
  });

  test("logs the missing binding and returns null in production", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await openAudioBucket()).toBeNull();
    expect(error).toHaveBeenCalledExactlyOnceWith(
      "TTS audio bucket: missing AUDIO binding",
    );
  });
});
