import { expect, type Page } from "@playwright/test";

import { waitForMagicLink } from "./mail";

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("電子郵件").fill(email);
  await page.getByRole("button", { name: "寄送登入連結" }).click();
  await expect(page.getByText("登入連結已寄出")).toBeVisible();
  const link = await waitForMagicLink(email);
  await page.goto(link);
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
  await expect(page.getByRole("heading", { name: "登入" })).toHaveCount(0);
}
