import { expect, test, type Page } from "@playwright/test";

import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

async function analyze(page: Page, input: string) {
  await page.goto("/");
  await page.getByLabel("日文").fill(input);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText(`解析完成：${input}`)).toBeVisible();
}

test("analyze rows can play and save individually, and show existing cards on reanalysis", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await installSpeechMock(page);
  await page.route("**/api/tts", (route) => route.fulfill({ status: 503 }));
  await signIn(page, `analyze-${Date.now()}@example.com`);
  const input = "明日の便に振り替えてもらいましたが、行くわけにはいかない。";
  await analyze(page, input);
  await expect(page.getByRole("heading", { name: "建議卡片" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "語速" })).toHaveCount(1);
  for (const [title, spoken] of [
    ["振り替える", "ふりかえて"],
    ["〜わけにはいかない", "わけにはいかない"],
    [input, input],
  ]) {
    const save = page.getByRole("button", { name: `收藏：${title}` });
    const row = page.getByRole("listitem").filter({ has: save });
    await expect(save).toBeEnabled();
    const speak = row.getByRole("button", { name: `朗讀：${spoken}` });
    await expect(speak).toBeEnabled();
    await speak.click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as Window & { __spokenTexts?: string[] }).__spokenTexts?.at(-1),
        ),
      )
      .toBe(spoken);
    await finishUtterance(page);
  }
  await shotPair(page, "r9-analysis");
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  const vocab = page.getByRole("button", { name: "收藏：振り替える" });
  await vocab.click();
  await expect(page.getByText("✓ 已收藏")).toHaveCount(1);
  const grammar = page.getByRole("button", { name: "收藏：〜わけにはいかない" });
  const grammarBounds = await grammar.boundingBox();
  expect(grammarBounds).not.toBeNull();
  expect(grammarBounds!.x + grammarBounds!.width).toBeLessThanOrEqual(390);
  await grammar.click();
  await expect(page.getByText("✓ 已收藏")).toHaveCount(2);
  await shotPair(page, "r9-saved");
  await page.goto("/cards");
  await expect(
    page.getByRole("heading", { name: "振り替える", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /振り替える/ }).click();
  await expect(page.getByText("ふりかえる", { exact: true })).toBeVisible();
  await expect(page.getByText("改換、調換", { exact: true })).toBeVisible();
  await page.goto("/cards");
  await page.getByRole("link", { name: /〜わけにはいかない/ }).click();
  await expect(page.getByText(input, { exact: true })).toBeVisible();
  await analyze(page, input);
  await expect(page.getByText("✓ 已收藏")).toHaveCount(2);
});

test("suggests a corrected sentence and hides sentences for a word list", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page, `analyze-correction-${Date.now()}@example.com`);
  await analyze(page, "私は昨日、映画を見ましたでした。");
  await expect(page.getByText("原文 見ましたでした")).toBeVisible();
  await expect(page.getByText("改成 見ました")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "收藏：私は昨日、映画を見ました。" }),
  ).toBeEnabled();
  await analyze(page, "欠航\n振り替え\n搭乗券");
  await expect(page.getByRole("heading", { name: "句子", exact: true })).toHaveCount(0);
  for (const word of ["欠航", "振り替え", "搭乗券"]) {
    await expect(page.getByRole("button", { name: `收藏：${word}` })).toBeEnabled();
  }
});
