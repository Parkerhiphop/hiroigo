import { expect, test } from "@playwright/test";

import { maybeShot } from "./helpers/shot";
import { signIn } from "./helpers/sign-in";

test("adding the same card offers a merge and keeps both contexts", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `cards-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/cards/new");
  await page.getByRole("textbox", { name: "字典形", exact: true }).fill("生物");
  await page.getByRole("textbox", { name: "讀音", exact: true }).fill("せいぶつ");
  await page.getByRole("textbox", { name: "中文意思", exact: true }).fill("生物、生命");
  await page.getByRole("textbox", { name: "例句", exact: true }).fill("生物学は面白い。");
  await page.getByRole("button", { name: "儲存" }).click();

  await expect(page).toHaveURL(/\/cards$/);
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "生物", exact: true }),
  });
  await expect(card.getByText("生物、生命")).toBeVisible();
  await page.getByRole("link", { name: /生物/ }).click();
  await expect(page.getByText("生物学は面白い。")).toBeVisible();
  await page.getByRole("link", { name: /卡片庫/ }).click();
  await maybeShot(page, "s1-cards-mobile");

  // Client navigation, so the preserved new-card route is what comes back.
  await page.getByRole("link", { name: "新增卡片" }).click();
  await expect(page).toHaveURL(/\/cards\/new$/);
  await expect(page.getByRole("textbox", { name: "字典形", exact: true })).toHaveValue(
    "",
  );
  await expect(page.getByRole("textbox", { name: "例句", exact: true })).toHaveValue("");

  await page.getByRole("textbox", { name: "字典形", exact: true }).fill("生物");
  await page.getByRole("textbox", { name: "讀音", exact: true }).fill("セイブツ");
  await page
    .getByRole("textbox", { name: "中文意思", exact: true })
    .fill("這不該蓋掉原本的意思");
  await page
    .getByRole("textbox", { name: "例句", exact: true })
    .fill("生物の授業がある。");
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
  await expect(card.getByRole("heading", { name: "生物", exact: true })).toHaveCount(1);
  await expect(card.getByText("生物、生命")).toBeVisible();
  await card.getByRole("link", { name: /生物/ }).click();
  const examples = page.getByRole("region", { name: "例句" });
  await expect(examples.getByText("生物学は面白い。")).toBeVisible();
  await expect(examples.getByText("生物の授業がある。")).toBeVisible();
  await expect(
    page.getByText("這不該蓋掉原本的意思").filter({ visible: true }),
  ).toHaveCount(0);
});
