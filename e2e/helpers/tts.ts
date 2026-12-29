import { expect, type Page } from "@playwright/test";

export async function waitForStoredSpeech(page: Page, text: string) {
  await expect
    .poll(() =>
      page.evaluate(async (sentence) => {
        const response = await fetch("/api/tts/plan", {
          method: "POST",
          headers: { "content-type": "application/json", "x-tts-provider": "fake" },
          body: JSON.stringify({ texts: [sentence] }),
        });
        if (!response.ok) return false;
        const plan = (await response.json()) as { pendingSentences: number };
        return plan.pendingSentences === 0;
      }, text),
    )
    .toBe(true);
}
