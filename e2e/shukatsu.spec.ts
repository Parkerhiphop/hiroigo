import { expect, test } from "@playwright/test";

import { finishUtterance, installSpeechMock } from "./helpers/speech";
import { signIn } from "./helpers/sign-in";

const markdown = [
  "## 自己紹介をお願いします",
  "請簡單自我介紹（1 分鐘版）",
  "",
  "- 關鍵字：",
  "\t- チャン・チェンイ",
  "\t- → フルスタック6年",
  "- 日文話稿：",
  "\t- [ ] 之後有其他公司可以設定專門的自我介紹",
  "\t- 現行版（リクルート面談 Q1）：",
  "\t\t> はじめまして、チャン・チェンイと申します。",
  "\t\t> フルスタックエンジニアとして、約6年の経験があります。",
  "- 英文話稿：",
  "\t- 現行版 v3（Rakuten ISG 練習）：",
  "\t\t> Hi, I'm Chang Cheng-Yi. Please call me Parker.",
  "\t- v2（已被 v3 取代）：",
  "\t\t> Hi, I'm Chang Cheng-Yi.",
  "- 待確認：（無）",
  "- 來源：[[GrokBot/Interviewer/リクルート初回面談 2026-11-04|リクルート初回面談 Q1]]",
  "",
  "## 志望動機を教えてください",
  "為什麼想加入",
  "",
  "- 關鍵字：（無）",
  "- 日文話稿：（無）",
  "- 英文話稿：（無）",
].join("\n");

test("import a note, rewrite the script, and keep the older version", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installSpeechMock(page);
  await signIn(page, `shukatsu-${Date.now()}@example.com`);

  const transcribed = await page.request.post("/api/interview/transcribe", {
    multipart: {
      audio: {
        name: "draft.webm",
        mimeType: "audio/webm",
        buffer: Buffer.from("webm"),
      },
    },
  });
  expect(transcribed.ok()).toBeTruthy();
  expect(await transcribed.json()).toEqual({
    transcript: "請用一分鐘介紹自己，我是全端工程師。",
  });

  await page.goto("/shukatsu/import");
  await expect(page.getByRole("heading", { name: "匯入就活題庫" })).toBeVisible();
  // A slow compile can hydrate the drop zone after the first change event and
  // drop the selected file. Setting it again is the same action a person takes.
  await expect(async () => {
    await page.getByLabel("Markdown 檔案").setInputFiles({
      name: "1 學經歷與求職問答.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(markdown),
    });
    await expect(page.getByText("學經歷與就活問答 2 題")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole("region", { name: "沒有日文話稿" })).toContainText(
    "志望動機を教えてください",
  );
  await page.getByRole("button", { name: "匯入 2 題" }).click();

  await expect(page).toHaveURL(/\/shukatsu$/);
  await expect(page.getByRole("heading", { name: "就活" })).toBeVisible();
  const script = "はじめまして、チャン・チェンイと申します。";
  await expect(page.getByText(script)).toHaveCount(0);

  await page.getByRole("button", { name: "自己紹介をお願いします" }).click();
  const japanese = page.getByRole("region", { name: "現行日文話稿" });
  await expect(japanese).toContainText(script);
  await expect(page.getByText("→ フルスタック6年")).toBeVisible();

  await page.getByRole("tab", { name: "英文" }).click();
  await expect(page.getByRole("region", { name: "現行英文話稿" })).toContainText(
    "Please call me Parker.",
  );
  await page.getByRole("tab", { name: "日文" }).click();

  await page.getByRole("button", { name: "整段朗讀題目" }).click();
  await page.waitForFunction(
    () =>
      (window as unknown as { __utteranceStarted?: boolean }).__utteranceStarted === true,
  );
  await finishUtterance(page);

  await page.getByLabel("草稿").fill("請用一分鐘自我介紹，我是全端工程師。");
  await page.getByRole("button", { name: "產生話稿" }).click();
  await expect(page.getByText("はじめまして。面接の練習です。")).toBeVisible();
  await expect(page.getByText("改成面試時說得出口的丁寧語。")).toBeVisible();

  const editor = page.getByLabel("面試話稿");
  await editor.fill(`${await editor.inputValue()}\n以上です。`);
  await page.getByRole("button", { name: "填入" }).click();
  await expect(japanese).toContainText("以上です。");
  await expect(japanese).not.toContainText("チャン・チェンイ");

  await page.getByText("先前版本").click();
  await expect(page.getByText(script)).toBeVisible();
});
