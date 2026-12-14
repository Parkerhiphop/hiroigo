import { expect, test, type Page } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";
import { installSpeechMock } from "./helpers/speech";

function spoken(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __spokenTexts?: string[] }).__spokenTexts ?? [],
  );
}

async function addVocab(page: Page, lemma: string, reading: string, meaning: string) {
  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill(lemma);
  await page.getByLabel("讀音").fill(reading);
  await page.getByLabel("中文意思").fill(meaning);
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);
}

test("auto-plays review cards when the account setting is on", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await installSpeechMock(page);
  const email = `r4-${Date.now()}@example.com`;
  await signIn(page, email);
  await addVocab(page, "諦める", "あきらめる", "放棄");
  await addVocab(page, "忖度", "そんたく", "揣測");

  const switchControl = page.getByRole("switch", { name: /卡片出現時自動發音/ });
  await page.goto("/settings");
  await expect(switchControl).not.toBeChecked();
  await switchControl.click();
  await expect(switchControl).toBeChecked();
  await expect
    .poll(async () => {
      const userId = await userIdByEmail(email);
      const { data } = await adminClient()
        .from("profiles")
        .select("settings")
        .eq("id", userId)
        .single();
      return (data?.settings as { autoplay_audio?: boolean } | null)?.autoplay_audio;
    })
    .toBe(true);
  await page.reload();
  await expect(switchControl).toBeChecked();
  await shotPair(page, "r4-settings");

  // The setting follows the account into a second browser.
  const other = await browser.newPage();
  await signIn(other, email);
  await other.goto("/settings");
  await expect(other.getByRole("switch", { name: /卡片出現時自動發音/ })).toBeChecked();
  await other.close();

  await page.goto("/review");
  await page.getByRole("button", { name: /開始複習/ }).click();
  // Cards speak their reading, as the manual speak button does.
  await expect.poll(() => spoken(page)).toHaveLength(1);
  const first = (await spoken(page))[0];
  expect(["あきらめる", "そんたく"]).toContain(first);
  await page.getByRole("button", { name: /顯示答案/ }).click();
  await expect.poll(() => spoken(page)).toHaveLength(2);
  await shotPair(page, "r4-review-back");
  await page.getByRole("button", { name: /簡單/ }).click();
  await expect.poll(() => spoken(page)).toHaveLength(3);
  const next = (await spoken(page)).at(-1);
  expect(["あきらめる", "そんたく"]).toContain(next);
  expect(next).not.toBe(first);

  // Turning it off from the review screen also turns off the setting.
  const toggle = page.getByRole("button", { name: "卡片出現時自動發音" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: /顯示答案/ }).click();
  await page.waitForTimeout(300);
  expect(await spoken(page)).toHaveLength(3);

  await page.goto("/settings");
  await expect(switchControl).not.toBeChecked();
});

test("every example has a speak button", async ({ page }) => {
  test.setTimeout(90_000);
  await installSpeechMock(page);
  const email = `r4-ex-${Date.now()}@example.com`;
  await signIn(page, email);
  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("続ける");
  await page.getByLabel("讀音").fill("つづける");
  await page.getByLabel("中文意思").fill("繼續");
  await page.getByLabel("例句", { exact: true }).fill("諦めずに続ける。");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page
    .getByRole("link", { name: /続ける/ })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "朗讀：諦めずに続ける。" }),
  ).toBeVisible();

  await page.goto("/review");
  await page.getByRole("button", { name: /開始複習/ }).click();
  await page.getByRole("button", { name: /顯示答案/ }).click();
  await expect(
    page.getByRole("button", { name: "朗讀：諦めずに続ける。" }),
  ).toBeVisible();
  // Auto-play is off by default, so nothing was spoken without a tap.
  expect(await spoken(page)).toEqual([]);
});
