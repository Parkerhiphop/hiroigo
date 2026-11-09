import { expect, test } from "@playwright/test";

const tabs = ["首頁", "解析", "卡片", "朗讀", "助手", "對話", "複習", "就活"] as const;

test("unauthenticated visit redirects to sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page).toHaveTitle("登入 · 拾い語");
  await expect(page.getByRole("link", { name: "拾い語" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "登入" })).toBeVisible();
  await expect(page.getByRole("button", { name: "寄送登入連結" })).toBeVisible();
  await expect(page.getByRole("button", { name: "使用 Google 繼續" })).toBeVisible();
  await expect(page.getByRole("button", { name: "使用 Passkey 登入" })).toBeVisible();
});

test("mobile tab bar renders", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/e2e/shell");
  const nav = page.getByRole("navigation", { name: "主要導覽" });
  await expect(nav).toBeVisible();
  for (const label of tabs) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "設定" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "拾い語" }).filter({ visible: true }),
  ).toHaveCount(1);
});

test("desktop uses the sidebar instead of the bottom tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/e2e/shell");
  const nav = page.getByRole("navigation", { name: "主要導覽" });
  await expect(nav).toBeVisible();
  await expect(page.getByRole("link", { name: "設定" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "拾い語" }).filter({ visible: true }),
  ).toHaveCount(1);
  const box = await nav.boundingBox();
  expect(box?.width ?? 0).toBeLessThan(320);
});
