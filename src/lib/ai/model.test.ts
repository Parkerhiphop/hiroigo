import { describe, expect, test } from "vitest";

import { estimateGeminiCostUsd, GEMINI_MODEL } from "@/lib/ai/model";

describe("GEMINI_MODEL", () => {
  test("uses the current Flash-Lite id, not a preview alias", () => {
    expect(GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
    expect(GEMINI_MODEL).not.toMatch(/preview|latest|exp/i);
  });
});

describe("estimateGeminiCostUsd", () => {
  test("prices one million input tokens at $0.30 and one million output tokens at $2.50", () => {
    expect(estimateGeminiCostUsd(1_000_000, 0)).toBe("0.30000000");
    expect(estimateGeminiCostUsd(0, 1_000_000)).toBe("2.50000000");
    expect(estimateGeminiCostUsd(1_000_000, 1_000_000)).toBe("2.80000000");
  });

  test("prices a short call from the per-token rate", () => {
    expect(estimateGeminiCostUsd(2, 1)).toBe("0.00000310");
  });

  test("treats missing or negative counts as zero", () => {
    expect(estimateGeminiCostUsd(0, 0)).toBe("0.00000000");
    expect(estimateGeminiCostUsd(-5, Number.NaN)).toBe("0.00000000");
  });
});
