import { expect, test } from "@playwright/test";

import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { signIn } from "./helpers/sign-in";

test("paste, keep the new cards, and leave the saved one unchecked", async ({ page }) => {
  test.setTimeout(90_000);
  await installSpeechMock(page);
  await signIn(page, `analyze-${Date.now()}@example.com`);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("生物");
  await page.getByLabel("讀音").fill("せいぶつ");
  await page.getByLabel("中文意思").fill("生物");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.getByRole("link", { name: "解析" }).click();
  await expect(page.getByRole("heading", { name: "解析" })).toBeVisible();
  await page.getByLabel("日文").fill("私は昨日、映画を見ましたでした。");
  await page.getByRole("button", { name: "解析", exact: true }).click();
  await page.getByRole("button", { name: "整句交給 AI" }).click();

  await expect(
    page.getByText("解析完成：私は昨日、映画を見ましたでした。"),
  ).toBeVisible();
  await expect(page.getByText("原文 見ましたでした")).toBeVisible();
  await expect(page.getByText("改成 見ました")).toBeVisible();
  await expect(page.getByText("丁寧語")).toBeVisible();

  const saved = page.getByRole("checkbox", { name: "已收藏：生物" });
  await expect(saved).toBeDisabled();
  await expect(saved).not.toBeChecked();

  const grammar = page.getByRole("checkbox", { name: "收藏：〜わけにはいかない" });
  await expect(grammar).toBeEnabled();
  await expect(grammar).not.toBeChecked();
  await grammar.check();

  const speak = page.getByRole("button", { name: "朗讀：〜わけにはいかない" });
  await expect(speak).toBeEnabled();
  await speak.click();
  await finishUtterance(page);

  await page.getByRole("button", { name: "儲存勾選的卡片" }).click();
  await expect(page.getByText("已儲存 1 張。")).toBeVisible();

  await page.goto("/cards");
  const grammarCard = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "〜わけにはいかない" }),
  });
  await expect(grammarCard.getByText("今さら断るわけにはいかない。")).toBeVisible();
  await expect(page.getByRole("heading", { name: "生物", exact: true })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "昨日、映画を見ました。" })).toHaveCount(
    0,
  );
});
