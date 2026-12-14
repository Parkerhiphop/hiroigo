import { expect, test } from "@playwright/test";

import { maybeShot } from "./helpers/shot";
import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { signIn } from "./helpers/sign-in";

test("read-aloud keeps the draft and advances the highlighted sentence", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await installSpeechMock(page);
  await signIn(page, `read-${Date.now()}@example.com`);
  await page.goto("/shadowing");

  const script = "おはようございます。今日はいい天気です。";
  await page.getByLabel("朗讀文字").fill(script);
  await page.reload();
  await expect(page.getByLabel("朗讀文字")).toHaveValue(script);

  await page.getByLabel("句間停頓").fill("0");
  await expect(page.getByRole("button", { name: "播放" })).toBeEnabled();
  await page.getByRole("button", { name: "播放" }).click();

  const items = page.locator("[data-reading-sentence]");
  await expect(items.nth(0)).toHaveAttribute("data-active", "true");
  await page.waitForFunction(
    () =>
      (window as unknown as { __utteranceStarted?: boolean }).__utteranceStarted === true,
  );
  await finishUtterance(page);
  await expect(items.nth(1)).toHaveAttribute("data-active", "true");
  await expect(items.nth(0)).toHaveAttribute("data-active", "false");
  await items.nth(1).scrollIntoViewIfNeeded();
  await maybeShot(page, "s1-read-aloud-mobile");
});

test("switches reading modes and practices a selected word in the passage", async ({
  page,
}) => {
  await installSpeechMock(page);
  await signIn(page, `read-mode-${Date.now()}@example.com`);
  await page.route("**/api/tts", (route) => route.fulfill({ status: 503 }));
  await page.goto("/shadowing");
  const script = "おはようございます。今日はいい天気です。";
  await page.getByLabel("朗讀文字").fill(script);
  await page.getByRole("button", { name: "唸整段", exact: true }).click();
  await expect(page.getByLabel("句間停頓")).toHaveCount(0);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __spokenTexts?: string[] }).__spokenTexts?.at(-1),
      ),
    )
    .toBe(script);
  await page.getByRole("button", { name: "分段唸", exact: true }).click();
  await expect(page.getByRole("button", { name: "播放", exact: true })).toBeVisible();
  await expect(page.getByLabel("句間停頓")).toBeVisible();
  await expect(page.getByRole("button", { name: "上一句" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "句子" })).toHaveCount(0);
  await page.locator("[data-reading-sentence]").nth(1).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __spokenTexts?: string[] }).__spokenTexts?.at(-1),
      ),
    )
    .toBe("今日はいい天気です。");
  await page.locator("[data-reading-passage]").evaluate((element) => {
    const node = element.querySelectorAll("[data-reading-sentence]")[1].firstChild!;
    const range = document.createRange();
    range.setStart(node, 5);
    range.setEnd(node, 7);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await page.getByRole("button", { name: "朗讀選取文字" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __spokenTexts?: string[] }).__spokenTexts?.at(-1),
      ),
    )
    .toBe("天気");
  await finishUtterance(page);
  await expect(page.getByRole("button", { name: "播放", exact: true })).toBeVisible();
});

test("keeps the reading controls on screen while scrolling a long passage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installSpeechMock(page);
  await signIn(page, `read-sticky-${Date.now()}@example.com`);
  await page.goto("/shadowing");
  const script = Array.from(
    { length: 30 },
    (_, i) => `これは${i + 1}番目の文です。`,
  ).join("");
  await page.getByLabel("朗讀文字").fill(script);
  await page.getByRole("button", { name: "唸整段", exact: true }).click();

  await page.locator("[data-reading-sentence]").last().scrollIntoViewIfNeeded();
  const controls = page.getByRole("group", { name: "播放控制" });
  await expect(
    controls.getByRole("button", { name: "播放", exact: true }),
  ).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "分段唸", exact: true }),
  ).toBeInViewport();
  const top = await controls.evaluate((element) => element.getBoundingClientRect().top);
  const headerBottom = await page
    .locator("header")
    .first()
    .evaluate((element) => element.getBoundingClientRect().bottom);
  expect(top).toBeGreaterThanOrEqual(headerBottom - 1);
  await maybeShot(page, "read-aloud-sticky-mobile");
});
