import { expect, test } from "@playwright/test";

import { signIn } from "./helpers/sign-in";

test("generates AI audio once and replays the stored clip", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `tts-${Date.now()}@example.com`);

  const synthesized: boolean[] = [];
  page.on("response", (response) => {
    if (response.request().method() !== "POST" || !response.url().endsWith("/api/tts"))
      return;
    const flag = response.headers()["x-tts-synthesized"];
    if (flag === "true" || flag === "false") synthesized.push(flag === "true");
  });

  await page.goto("/read");
  await page.getByLabel("朗讀文字").fill("Kafka を使っています。React も書きました。");
  await page.getByRole("button", { name: "全部生成 AI 語音" }).click();
  await expect(page.getByText(/這段共 2 句、\d+ 字/)).toBeVisible();
  expect(synthesized).toEqual([]);

  await page.getByRole("button", { name: "開始生成" }).click();
  await expect(page.getByText("已生成 2 句。之後播放不會再產生一次。")).toBeVisible();
  await expect.poll(() => synthesized).toEqual([true, true]);

  await page.getByLabel("句間停頓").fill("3");
  await page.getByRole("button", { name: "播放" }).click();
  await expect(page.getByText("正在使用 AI 語音。")).toBeVisible();
  await page.getByRole("button", { name: "停止" }).click();
  await expect.poll(() => synthesized).toEqual([true, true, false]);

  await page.getByRole("button", { name: /重新生成/ }).click();
  await expect.poll(() => synthesized).toEqual([true, true, false, true]);
});
