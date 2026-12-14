import { expect, test } from "@playwright/test";

import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { signIn } from "./helpers/sign-in";

test("paste a sentence and save only one suggested card", async ({ page }) => {
  test.setTimeout(90_000);
  await installSpeechMock(page);
  await signIn(page, `analyze-${Date.now()}@example.com`);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("生物");
  await page.getByLabel("讀音").fill("せいぶつ");
  await page.getByLabel("中文意思").fill("生物");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.getByRole("link", { name: "輸入" }).click();
  await expect(page.getByRole("heading", { name: "今天想查什麼？" })).toBeVisible();
  await page.getByLabel("日文").fill("私は昨日、映画を見ましたでした。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await page.getByRole("button", { name: "整句交給 AI" }).click();

  await expect(
    page.getByText("解析完成：私は昨日、映画を見ましたでした。"),
  ).toBeVisible();
  await expect(page.getByText("原文 見ましたでした")).toBeVisible();
  await expect(page.getByText("改成 見ました")).toBeVisible();
  await expect(page.getByText("丁寧語")).toBeVisible();

  await expect(page.getByText("✓ 已收藏")).toBeVisible();
  await expect(page.getByRole("button", { name: "收藏：生物" })).toHaveCount(0);
  const grammar = page.getByRole("button", { name: "收藏：〜わけにはいかない" });
  const speak = page.getByRole("button", { name: "朗讀：〜わけにはいかない" });
  await expect(speak).toBeEnabled();
  await speak.click();
  await finishUtterance(page);

  await grammar.click();
  await expect(page.getByText("✓ 已收藏")).toHaveCount(2);

  await page.goto("/cards");
  await expect(page.getByRole("heading", { name: "生物", exact: true })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "昨日、映画を見ました。" })).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: /〜わけにはいかない/ }).click();
  await expect(page.getByText("今さら断るわけにはいかない。")).toBeVisible();
});
