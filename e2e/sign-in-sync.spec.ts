import { expect, test } from "@playwright/test";

import { waitForMagicLink } from "./helpers/mail";

test("a magic link opened in another tab sends this tab home", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `sync-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await page.getByLabel("電子郵件").fill(email);
  await page.getByRole("button", { name: "寄送登入連結" }).click();
  await expect(page.getByText("登入連結已寄出")).toBeVisible();
  await expect(page.getByText("另一個瀏覽器")).toBeVisible();

  const link = await waitForMagicLink(email);
  const other = await page.context().newPage();
  await other.goto(link);
  await other.waitForURL((url) => !url.pathname.startsWith("/sign-in"));

  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "登入" })).toHaveCount(0);
});
