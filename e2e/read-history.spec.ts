import { expect, test } from "@playwright/test";

import { signIn } from "./helpers/sign-in";

test("saves a passage, replays the stored audio, then renames and deletes it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `history-${Date.now()}@example.com`);

  const synthesized: boolean[] = [];
  page.on("response", (response) => {
    if (response.request().method() !== "POST" || !response.url().endsWith("/api/tts")) {
      return;
    }
    const flag = response.headers()["x-tts-synthesized"];
    if (flag === "true" || flag === "false") synthesized.push(flag === "true");
  });

  await page.goto("/read");
  const passage = "おはようございます。";
  await page.getByLabel("朗讀文字").fill(passage);
  await page.getByRole("button", { name: "播放" }).click();

  const history = page.getByRole("region", { name: "朗讀紀錄" });
  await expect(history.getByText(passage)).toBeVisible();
  await expect(history.getByText(/上次播放/)).toBeVisible();
  await expect.poll(() => synthesized).toEqual([true]);

  await page.getByLabel("朗讀文字").fill("別の文章です。");
  await history.getByRole("button", { name: "重播" }).click();
  await expect(page.getByLabel("朗讀文字")).toHaveValue(passage);
  await expect.poll(() => synthesized).toEqual([true, false]);

  await history.getByRole("button", { name: "重新命名" }).click();
  await page.getByLabel("朗讀標題").fill("朝の挨拶");
  await page.getByRole("button", { name: "儲存標題" }).click();
  await expect(history.getByText("朝の挨拶")).toBeVisible();

  await history.getByRole("button", { name: "刪除" }).click();
  await expect(history.getByText("朝の挨拶")).toHaveCount(0);
});
