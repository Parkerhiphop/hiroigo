import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const sentence = "明日の便に振り替えてもらいましたが、行くわけにはいかない。";
const google = (page: Page) => page.getByRole("tab", { name: "Google" });
const ai = (page: Page) => page.getByRole("tab", { name: "AI" });
const panel = (page: Page) => page.getByRole("tabpanel");
async function submit(page: Page, text: string) {
  await page.getByLabel("日文").fill(text);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
}

test("translates once per input, shares full AI analysis, and wraps at 390px", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `r13-${randomUUID()}@example.com`;
  await signIn(page, email);
  const userId = await userIdByEmail(email);
  const admin = adminClient();
  const usage = async (kind: string) => {
    const { count, error } = await admin
      .from("usage_event")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("kind", kind);
    expect(error).toBeNull();
    return count;
  };

  await submit(page, sentence);
  await expect(google(page)).toHaveAttribute("aria-selected", "true");
  await expect(panel(page)).toHaveText(`【譯】${sentence}`);
  expect(await usage("translate")).toBe(1);
  expect(await usage("analyze")).toBe(0);
  await shotPair(page, "r13-translation");
  await page.getByRole("button", { name: "重新斷詞" }).click();
  await expect(page.getByRole("button", { name: "重新斷詞" })).toBeEnabled();
  expect(await usage("translate")).toBe(1);

  await ai(page).click();
  await expect(panel(page).getByRole("button", { name: "用 AI 翻譯" })).toBeVisible();
  await google(page).click();
  await ai(page).click();
  expect(await usage("translate")).toBe(1);
  expect(await usage("analyze")).toBe(0);
  await panel(page).getByRole("button", { name: "用 AI 翻譯" }).click();
  await expect(page.getByRole("heading", { name: "總結", exact: true })).toBeVisible();
  await expect(panel(page)).toHaveText("請人把班機改到明天了，但我不能去。");
  await expect(page.getByRole("heading", { name: "翻譯", exact: true })).toHaveCount(1);
  expect(await usage("analyze")).toBe(1);
  await shotPair(page, "r13-ai-tab");

  const next = "明日は晴れるかな。";
  await submit(page, next);
  await expect(google(page)).toHaveAttribute("aria-selected", "true");
  await expect(panel(page)).toHaveText(`【譯】${next}`);
  expect(await usage("translate")).toBe(2);
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText(`解析完成：${next}`)).toBeVisible();
  await expect(google(page)).toHaveAttribute("aria-selected", "true");
  await ai(page).click();
  await expect(panel(page).getByRole("button", { name: "用 AI 翻譯" })).toHaveCount(0);
  expect(await usage("analyze")).toBe(2);

  const long = "明日の便に振り替えて。".repeat(50);
  await submit(page, long);
  await expect(panel(page).getByRole("button", { name: "翻譯這段" })).toBeVisible();
  expect(await usage("translate")).toBe(2);
  await panel(page).getByRole("button", { name: "翻譯這段" }).click();
  await expect(panel(page)).toHaveText(`【譯】${long}`);
  expect(await usage("translate")).toBe(3);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await google(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await submit(page, "明日、便、試験、台風、飛行機、欠航、場合、振り替える");
  await expect(page.getByRole("tablist", { name: "翻譯來源" })).toHaveCount(0);
  await page.getByLabel("日文").fill("明日、便、振り替える");
  await expect(page.getByRole("tablist", { name: "翻譯來源" })).toHaveCount(0);
  await page.getByLabel("日文").fill("明日");
  await expect(page.getByRole("tablist", { name: "翻譯來源" })).toHaveCount(0);
  expect(await usage("translate")).toBe(3);
});

test("keeps local results on failure and retries Google translation", async ({
  page,
}) => {
  await signIn(page, `r13-retry-${randomUUID()}@example.com`);
  // Fail only the first sentence-translation request at the network boundary.
  let failed = false;
  await page.route("**/", async (route) => {
    const request = route.request();
    if (
      !failed &&
      request.headers()["next-action"] &&
      request.postData() === JSON.stringify([sentence])
    ) {
      failed = true;
      await route.fulfill({ status: 500, body: "translation failed" });
    } else await route.continue();
  });
  await submit(page, sentence);
  await expect(panel(page).getByText("翻譯失敗。")).toBeVisible();
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
  await panel(page).getByRole("button", { name: "重試" }).click();
  await expect(panel(page)).toHaveText(`【譯】${sentence}`);
});
