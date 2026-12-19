import { expect, test, type Page } from "@playwright/test";

import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { signIn } from "./helpers/sign-in";

const input = "可以幫我確認一下嗎";
const plainLines = [
  "確認していただけますか。",
  "ちょっと確認してくれる？",
  "ご確認いただけますでしょうか。",
];
const registers = ["丁寧語", "タメ口", "敬語"];

async function translate(page: Page, text: string) {
  await page.getByRole("button", { name: "日文怎麼說", pressed: false }).click();
  await page.getByRole("textbox", { name: "輸入中文" }).fill(text);
  await page.getByRole("button", { name: "翻成日文" }).click();
}

test("shows all registers at 390px, plays and copies each line, and saves a card", async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await installSpeechMock(page);
  await page.route("**/api/tts", (route) => route.abort());
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, `s4-plain-${Date.now()}@example.com`);
  const result = page.getByRole("region", { name: "翻譯結果" });

  await translate(page, input);
  await expect(result.getByText("最自然")).toBeVisible();
  await expect(
    result.getByText("客氣地請對方確認，適合同事之間或一般工作往來。"),
  ).toBeVisible();
  for (const register of registers) {
    await expect(result.getByText(register, { exact: true })).toHaveCount(1);
  }
  await expect(result.getByRole("button", { name: "複製", exact: true })).toHaveCount(3);
  for (const [index, line] of plainLines.entries()) {
    await result.getByRole("button", { name: `朗讀：${line}`, exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as Window & { __spokenTexts?: string[] }).__spokenTexts?.at(-1),
        ),
      )
      .toBe(line);
    await finishUtterance(page);
    const copy = result.getByRole("button", { name: "複製", exact: true }).nth(index);
    await copy.click();
    await expect(result.getByRole("button", { name: "已複製" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(line);
    await expect(result.getByRole("button", { name: "已複製" })).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({
    path: testInfo.outputPath("translation-mobile.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("translation-desktop.png"),
    fullPage: true,
  });
  await expect(page.getByRole("heading", { name: "最近查詢" })).toHaveCount(0);

  await page.getByRole("button", { name: "收藏：確認", exact: true }).click();
  await expect(page.getByText("✓ 已加入")).toBeVisible();
  await page.goto("/cards");
  await page.getByRole("link", { name: /確認/ }).click();
  await expect(page.getByText(input, { exact: true })).toBeVisible();
  await expect(page.getByText(plainLines[0], { exact: true })).toBeVisible();

  await page.goto(`/?mode=ja&q=${encodeURIComponent(input)}`);
  await expect(page.getByRole("textbox", { name: "輸入中文" })).toHaveValue(input);
  await expect(result).toHaveCount(0);
  await page.getByRole("button", { name: "翻成日文" }).click();
  await expect(page.getByText("已經有這張卡")).toBeVisible();
});

test("displays separate interpretations and explains Taiwan slang", async ({ page }) => {
  await signIn(page, `s4-meanings-${Date.now()}@example.com`);
  await translate(page, "他走了");
  const result = page.getByRole("region", { name: "翻譯結果" });
  await expect(result.getByText("這句有不只一種意思，分開翻給你看")).toBeVisible();
  for (const meaning of ["他離開了", "他過世了"]) {
    const interpretation = result.getByRole("region", { name: `如果你是指：${meaning}` });
    for (const register of registers) {
      await expect(interpretation.getByText(register, { exact: true })).toHaveCount(1);
    }
  }

  await page.getByRole("textbox", { name: "輸入中文" }).fill("他很機車");
  await page.getByRole("button", { name: "翻成日文" }).click();
  await expect(result.getByRole("heading", { name: "先說明" })).toBeVisible();
  await expect(result.getByText(/「機車」在這裡是指很煩、很難搞/)).toBeVisible();
});

test("auto-switches on submit, reverts to analyze, and keeps Japanese terms in analyze", async ({
  page,
}) => {
  await signIn(page, `s4-switch-${Date.now()}@example.com`);
  const analyze = page.getByRole("button", { name: "解析日文", pressed: true });
  const text = "你今天很累嗎";
  await page.getByRole("textbox", { name: "日文" }).fill(text);
  await expect(analyze).toBeVisible();
  await expect(page.getByText("尋找已有的卡片…")).toHaveCount(0);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "日文怎麼說", pressed: true }),
  ).toBeVisible();
  await expect(page.getByText("看起來是中文，已改用『日文怎麼說』")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "翻譯結果" }).getByText("今日は疲れましたか。"),
  ).toBeVisible();
  await page.getByText("改回解析日文").click();
  await expect(analyze).toBeVisible();
  await expect(page.getByText(`解析完成：${text}`)).toBeVisible();

  for (const japanese of ["勉強", "確認事項"]) {
    await page.getByRole("textbox", { name: "日文" }).fill(japanese);
    await page.getByRole("button", { name: /用 AI 解析/ }).click();
    await expect(analyze).toBeVisible();
    await expect(page.getByText(`解析完成：${japanese}`)).toBeVisible();
  }
});

test("shows the input limit, retries an error, and disables submit offline", async ({
  page,
  context,
}) => {
  await signIn(page, `s4-errors-${Date.now()}@example.com`);
  await page.getByRole("button", { name: "日文怎麼說" }).click();
  const textbox = page.getByRole("textbox", { name: "輸入中文" });
  const submit = page.getByRole("button", { name: "翻成日文" });
  await textbox.fill("字".repeat(501));
  await expect(page.getByText("一次最多 500 個字。")).toBeVisible();
  await expect(submit).toBeDisabled();

  await textbox.fill("失敗測試");
  await submit.click();
  await expect(page.getByText("AI 暫時沒有回應，請再試一次。")).toBeVisible();
  await page.getByRole("button", { name: "重試" }).click();
  await expect(page.getByText("AI 暫時沒有回應，請再試一次。")).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText("目前離線，連線後才能查詢")).toBeVisible();
  await expect(submit).toBeDisabled();
});
