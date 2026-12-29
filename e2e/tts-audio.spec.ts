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

  await page.goto("/shadowing");
  await page.getByLabel("朗讀文字").fill("Kafka を使っています。React も書きました。");
  await page.getByText("預先產生 AI 語音", { exact: true }).click();
  await page.getByRole("button", { name: "全部生成 AI 語音" }).click();
  await expect(page.getByText(/這段共 2 句、\d+ 字/)).toBeVisible();
  expect(synthesized).toEqual([]);

  await page.getByRole("button", { name: "開始生成" }).click();
  await expect(page.getByText("已生成 2 句。之後播放不會再產生一次。")).toBeVisible();
  await expect.poll(() => synthesized).toEqual([true, true]);

  const settings = page.getByRole("region", { name: "朗讀設定" });
  const controls = page.getByRole("group", { name: "播放控制" });
  await settings.getByLabel("句間停頓").fill("3");
  await controls.getByRole("button", { name: "重複這句" }).click();
  await controls.getByRole("button", { name: "播放", exact: true }).click();
  await expect(page.getByText("正在使用 AI 語音。")).toBeVisible();
  await controls.getByRole("button", { name: "停止", exact: true }).click();
  await expect.poll(() => synthesized).toEqual([true, true, false]);

  await settings.getByRole("button", { name: /^重新生成：/ }).click();
  await expect.poll(() => synthesized).toEqual([true, true, false, true]);
});
