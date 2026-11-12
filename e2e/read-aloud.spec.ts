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
  await page.goto("/read");

  const script = "おはようございます。今日はいい天気です。";
  await page.getByLabel("朗讀文字").fill(script);
  await page.reload();
  await expect(page.getByLabel("朗讀文字")).toHaveValue(script);

  await page.getByLabel("句間停頓").fill("0");
  await expect(page.getByRole("button", { name: "播放" })).toBeEnabled();
  await page.getByRole("button", { name: "播放" }).click();

  const items = page.getByRole("listitem");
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
