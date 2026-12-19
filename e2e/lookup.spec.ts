import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

test("matches a saved card before AI and badges lookup counts", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `lookup-${Date.now()}@example.com`;
  await signIn(page, email);
  await page.request.get("/api/e2e/ai-calls?reset=1");

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("諦める");
  await page.getByLabel("讀音").fill("あきらめる");
  await page.getByLabel("中文意思").fill("放棄");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/");
  await page.getByLabel("日文").fill("あきら");
  await expect(page.getByRole("option", { name: /諦める/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "沒有想要的？用 AI 解析「あきら」", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("常查未收藏")).toHaveCount(0);
  await expect(page.getByText("已查")).toHaveCount(0);
  await shotPair(page, "lookup-matches");

  await page.getByLabel("日文").press("Enter");
  await expect(page).toHaveURL(/\/cards\/[a-f\d-]+\?from=%2F$/);
  const title = page.getByRole("heading", { name: "諦める", exact: true, level: 1 });
  const opened = page.getByRole("main").locator("header").filter({ has: title });
  await expect(title).toBeVisible();
  await expect(opened.getByText("放棄")).toBeVisible();
  await expect(opened.getByText("查 1")).toBeVisible();
  const afterMatch = await page.request.get("/api/e2e/ai-calls");
  expect(await afterMatch.json()).toMatchObject({ calls: 0 });

  const backToHome = page.getByRole("link", { name: "← 首頁", exact: true });
  await expect(backToHome).toBeVisible();
  await backToHome.click();
  await expect(page).toHaveURL("/");
  await page.getByLabel("日文").fill("ぬぺぽぴ");
  await expect(page.getByText("沒有符合的卡片，字典也查不到")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "用 AI 解析", exact: true }),
  ).toBeVisible();
  await shotPair(page, "lookup-no-match");
  await page.getByLabel("日文").press("Enter");
  await expect(page.getByText("解析完成：ぬぺぽぴ")).toBeVisible();
  const word = page.getByRole("listitem").filter({ hasText: "ぬぺぽぴ" });
  await expect(word.getByText("查 1")).toBeVisible();
  await expect(page.getByText("常查未收藏")).toHaveCount(0);
  await shotPair(page, "lookup-ai-badge");

  const afterAi = await page.request.get("/api/e2e/ai-calls");
  expect((await afterAi.json()).calls).toBe(1);

  await page
    .getByLabel("日文")
    .fill("これはテストのための長い文章で、生物という単語を含んでいます。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText("解析完成：これはテストのための長い文章")).toBeVisible();
  const content = page
    .getByRole("listitem")
    .filter({ hasText: "生物" })
    .filter({ hasText: "查 1" });
  await expect(content).toBeVisible();
  const particle = page.getByRole("listitem").filter({ hasText: "助詞" });
  await expect(particle.getByText(/^查 /)).toHaveCount(0);

  await page.goto("/cards");
  const saved = page.getByRole("article").filter({ hasText: "諦める" });
  await expect(saved.getByText("查 1")).toBeVisible();
  await expect(page.getByText("已查")).toHaveCount(0);
  await shotPair(page, "lookup-card-list");

  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: state } = await admin
    .from("review_state")
    .select("due, stability, difficulty")
    .eq("user_id", userId);
  expect(state ?? []).toEqual([]);
});
