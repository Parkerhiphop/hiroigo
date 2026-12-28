import { expect, type Page } from "@playwright/test";

/** Waits for the first client fetch to update the server-seeded list. */
export async function waitForTriageReady(
  page: Page,
  clientContent = page.getByText("這個範圍的新卡都看完了", { exact: true }),
) {
  await expect(clientContent).toBeVisible();
}
