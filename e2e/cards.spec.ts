import { expect, test } from "@playwright/test";

import { maybeShot } from "./helpers/shot";
import { signIn } from "./helpers/sign-in";

test("adding the same card offers a merge and keeps both contexts", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `cards-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("生物");
  await page.getByLabel("讀音").fill("せいぶつ");
  await page.getByLabel("中文意思").fill("生物、生命");
  await page.getByLabel("例句", { exact: true }).fill("生物学は面白い。");
  await page.getByRole("button", { name: "儲存" }).click();

  await expect(page).toHaveURL(/\/cards$/);
  await expect(page.getByRole("heading", { name: "生物", exact: true })).toBeVisible();
  await expect(page.getByText("生物、生命")).toBeVisible();
  await expect(page.getByText("生物学は面白い。")).toBeVisible();
  await maybeShot(page, "s1-cards-mobile");

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("生物");
  await page.getByLabel("讀音").fill("セイブツ");
  await page.getByLabel("中文意思").fill("這不該蓋掉原本的意思");
  await page.getByLabel("例句", { exact: true }).fill("生物の授業がある。");
  await page.getByRole("button", { name: "儲存" }).click();

  await expect(page.getByText("已收藏", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "把這個例句加到已收藏的卡片" })
    .evaluate((element) => {
      element.scrollIntoView({ block: "center" });
    });
  await maybeShot(page, "s1-add-card-mobile");
  await page.getByRole("button", { name: "把這個例句加到已收藏的卡片" }).click();

  await expect(page).toHaveURL(/\/cards$/);
  await expect(page.getByRole("heading", { name: "生物", exact: true })).toHaveCount(1);
  await expect(page.getByText("生物学は面白い。")).toBeVisible();
  await expect(page.getByText("生物の授業がある。")).toBeVisible();
  await expect(page.getByText("生物、生命")).toBeVisible();
  await expect(page.getByText("這不該蓋掉原本的意思")).toHaveCount(0);
});
