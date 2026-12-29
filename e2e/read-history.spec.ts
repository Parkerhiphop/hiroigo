import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./helpers/sign-in";
import { waitForStoredSpeech } from "./helpers/tts";

test("saves a passage, replays stored audio, then renames and confirms delete", async ({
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

  await page.goto("/shadowing");
  const passage = "おはようございます。";
  await page.getByLabel("朗讀文字").fill(passage);
  await page.getByRole("button", { name: "播放", exact: true }).click();

  const history = page.getByRole("region", { name: "朗讀紀錄" });
  await expect(history.getByText("未命名朗讀")).toBeVisible();
  await expect(history.getByText(passage)).toBeVisible();
  await expect(history.getByText(/上次播放/)).toBeVisible();
  await expect.poll(() => synthesized).toEqual([true]);

  await waitForStoredSpeech(page, passage);
  await page.reload();
  await page.getByLabel("朗讀文字").fill("別の文章です。");
  await history.getByRole("button", { name: "重播" }).click();
  await expect(page.getByLabel("朗讀文字")).toHaveValue(passage);
  await expect(page.getByLabel("標題（選填）")).toHaveValue("未命名朗讀");
  await expect.poll(() => synthesized).toEqual([true, false]);

  await history.getByRole("button", { name: "編輯標題：未命名朗讀" }).click();
  await page.getByLabel("朗讀標題").fill("朝の挨拶");
  await page.getByLabel("朗讀標題").press("Enter");
  await expect(history.getByText("朝の挨拶")).toBeVisible();

  await history.getByRole("button", { name: "編輯標題：朝の挨拶" }).click();
  await page.getByLabel("朗讀標題").fill("不會留下");
  await page.getByLabel("朗讀標題").press("Escape");
  await expect(history.getByText("朝の挨拶")).toBeVisible();
  await expect(history.getByText("不會留下")).toHaveCount(0);

  await history.getByRole("button", { name: "編輯標題：朝の挨拶" }).click();
  await page.getByLabel("朗讀標題").fill("   ");
  await page.getByLabel("朗讀標題").press("Enter");
  await expect(history.getByText("未命名朗讀")).toBeVisible();
  await expect(history.getByText("朝の挨拶")).toHaveCount(0);

  await history.getByRole("button", { name: "刪除" }).click();
  await expect(
    history.getByText("確定刪除「未命名朗讀」？刪除後無法復原。"),
  ).toBeVisible();
  await expect(history.getByRole("button", { name: /未命名朗讀/ })).toBeVisible();
  await history.getByRole("button", { name: "取消" }).click();
  await expect(history.getByText("確定刪除「未命名朗讀」？刪除後無法復原。")).toHaveCount(
    0,
  );
  await expect(history.getByText("未命名朗讀")).toBeVisible();

  await history.getByRole("button", { name: "刪除" }).click();
  await history.getByRole("button", { name: "刪除" }).click();
  await expect(history.getByText("未命名朗讀")).toHaveCount(0);
  await expect(history.getByText("開始播放之後，這段文字會留在這裡。")).toBeVisible();
});

test("keeps an optional title and shows the soft length guide", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `title-${Date.now()}@example.com`);
  await page.goto("/shadowing");

  const title = page.getByLabel("標題（選填）");
  const script = page.getByLabel("朗讀文字");
  await expect(title).toHaveAttribute("placeholder", "標題（選填）");
  await expect(title).toHaveAttribute("maxlength", "80");
  await expect(script).toHaveAttribute(
    "placeholder",
    "貼上要朗讀的話稿（一分半約 450 字以內）",
  );
  await expect(page.getByText("0 字 · 一分半約 450 字")).toBeVisible();
  await script.fill("あ".repeat(451));
  await expect(
    page.getByText("451 字 · 一分半約 450 字（僅供參考，仍可播放）"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "播放", exact: true })).toBeEnabled();

  const passage = "おはようございます。\n次の行です。";
  await script.fill(passage);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  const card = history.getByRole("listitem");
  await expect(card.getByText("未命名朗讀")).toBeVisible();
  await expect(card.locator("[data-reading-preview]")).toHaveText(
    "おはようございます。 次の行です。",
  );
  await expect(card.getByText("おはようございます。", { exact: true })).toHaveCount(0);

  await stopPlayback(page);
  await title.fill("朝の挨拶");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(history.getByText("朝の挨拶")).toBeVisible();
  await expect(history.getByText("未命名朗讀")).toHaveCount(0);

  await stopPlayback(page);
  await title.fill("");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(history.getByText("朝の挨拶")).toBeVisible();
  await expect(history.getByText("未命名朗讀")).toHaveCount(0);

  await title.fill("暫時的標題");
  await script.fill("別の文章です。");
  await history.getByRole("button", { name: "重播" }).click();
  await expect(title).toHaveValue("朝の挨拶");
  await expect(script).toHaveValue(passage);
});

test("expands cards independently and edits the passage in place", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `cards-${Date.now()}@example.com`);

  const ttsTexts: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().endsWith("/api/tts")) return;
    const body = request.postDataJSON() as { text?: string };
    ttsTexts.push(body.text ?? "");
  });

  await page.goto("/shadowing");
  const first = "おはようございます。\n\n今日は   いい天気です。";
  const second = "こんばんは。明日も頑張ります。";
  await page.getByLabel("標題（選填）").fill("朝");
  await page.getByLabel("朗讀文字").fill(first);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  const morning = history.locator("[data-reading-title='朝']");
  await expect(morning.locator("[data-reading-preview]")).toHaveText(
    "おはようございます。 今日は いい天気です。",
  );
  await expect(morning.locator("[data-reading-preview]")).toHaveCSS(
    "-webkit-line-clamp",
    "2",
  );

  await page.getByLabel("朗讀文字").fill(second);
  await page.getByLabel("標題（選填）").fill("夜");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const evening = history.locator("[data-reading-title='夜']");
  await expect(evening.locator("[data-reading-preview]")).toBeVisible();
  await shot(page, "collapsed");

  await morning.locator("button[aria-expanded]").click();
  await expect(morning.locator("[data-reading-body]")).toHaveText(first);
  await evening.locator("button[aria-expanded]").click();
  await expect(evening.locator("[data-reading-body]")).toHaveText(second);
  await expect(morning.locator("[data-reading-body]")).toBeVisible();
  await shot(page, "expanded");

  await morning.getByRole("button", { name: "重播" }).click();
  await expect(morning.locator("[data-reading-body]")).toBeVisible();
  await stopPlayback(page);
  await waitForStoredSpeech(page, "おはようございます。");
  await morning.getByRole("button", { name: "編輯標題：朝" }).click();
  await expect(morning.locator("[data-reading-body]")).toBeVisible();
  await morning.getByLabel("朗讀標題").press("Escape");

  const toggle = morning.locator("button[aria-expanded]");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(morning.locator("[data-reading-body]")).toBeVisible();

  const beforeCancel = ttsTexts.length;
  await morning.getByRole("button", { name: "編輯", exact: true }).click();
  const editor = page.getByLabel("編輯話稿");
  await editor.fill("這段不會存。");
  await editor.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(morning.locator("button[aria-expanded]")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await morning.getByRole("button", { name: "取消" }).click();
  await expect(morning.locator("[data-reading-body]")).toHaveText(first);
  expect(ttsTexts).toHaveLength(beforeCancel);

  await morning.getByRole("button", { name: "編輯", exact: true }).click();
  await editor.fill("おはようございます。\n初めての文です。");
  await shot(page, "edit");
  let releasePlan = () => {};
  const planGate = new Promise<void>((resolve) => {
    releasePlan = resolve;
  });
  await page.route("**/api/tts/plan", async (route) => {
    await planGate;
    await route.continue();
  });
  await morning.getByRole("button", { name: "儲存並重新生成語音" }).click();
  await expect(morning.getByText("正在為新的話稿產生語音…")).toBeVisible();
  await expect(morning.getByRole("button", { name: "重播" })).toBeDisabled();
  const callsBeforeRelease = ttsTexts.length;
  releasePlan();
  await expect(morning.locator("[data-reading-body]")).toHaveText(
    "おはようございます。\n初めての文です。",
  );
  await expect(morning.getByText("正在為新的話稿產生語音…")).toHaveCount(0);
  await expect
    .poll(() => ttsTexts.slice(callsBeforeRelease))
    .toEqual(["初めての文です。"]);
  await expect(page.getByLabel("朗讀文字")).toHaveValue(
    "おはようございます。\n初めての文です。",
  );
  await page.unroute("**/api/tts/plan");

  await evening.getByRole("button", { name: "刪除" }).click();
  await expect(evening.getByText("確定刪除「夜」？刪除後無法復原。")).toBeVisible();
  await expect(evening.getByText("夜", { exact: true })).toBeVisible();
  await shot(page, "delete");
});

test("refuses an edit that copies another passage", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `conflict-${Date.now()}@example.com`);
  await page.goto("/shadowing");

  await page.getByLabel("標題（選填）").fill("甲");
  await page.getByLabel("朗讀文字").fill("甲の文章です。");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  await expect(history.getByText("甲", { exact: true })).toBeVisible();

  await page.getByLabel("朗讀文字").fill("乙の文章です。");
  await page.getByLabel("標題（選填）").fill("乙");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const other = history.getByRole("listitem").filter({ hasText: "乙" });
  await expect(other).toBeVisible();

  await stopPlayback(page);
  const ttsCalls: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/tts")) {
      ttsCalls.push(new URL(request.url()).pathname);
    }
  });
  await other.locator("button[aria-expanded]").click();
  await other.getByRole("button", { name: "編輯", exact: true }).click();
  await page.getByLabel("編輯話稿").fill("甲の文章です。");
  await other.getByRole("button", { name: "儲存並重新生成語音" }).click();
  await expect(
    other.getByText(
      "這段文字已在「甲」裡。請改到那一筆編輯，或再改一下文字。話稿尚未儲存。",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("編輯話稿")).toHaveValue("甲の文章です。");
  expect(ttsCalls).toEqual([]);
  await page.reload();
  const saved = history.getByRole("listitem").filter({ hasText: "乙" });
  await expect(saved.locator("[data-reading-preview]")).toHaveText("乙の文章です。");
});

test("keeps an edited passage when the daily voice cap is spent", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({
    "x-tts-provider": "fake",
    "x-tts-char-cap": "10",
  });
  await signIn(page, `cap-${Date.now()}@example.com`);

  const synthesized: boolean[] = [];
  page.on("response", (response) => {
    if (response.request().method() !== "POST" || !response.url().endsWith("/api/tts")) {
      return;
    }
    const flag = response.headers()["x-tts-synthesized"];
    if (flag === "true" || flag === "false") synthesized.push(flag === "true");
  });

  await page.goto("/shadowing");
  await page.getByLabel("標題（選填）").fill("上限");
  await page.getByLabel("朗讀文字").fill("おはようございます。");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  const card = history.getByRole("listitem").filter({ hasText: "上限" });
  await expect.poll(() => synthesized).toEqual([true]);

  await waitForStoredSpeech(page, "おはようございます。");
  await card.locator("button[aria-expanded]").click();
  await card.getByRole("button", { name: "編輯", exact: true }).click();
  await page.getByLabel("編輯話稿").fill("おはようございます。追記です。");
  await card.getByRole("button", { name: "儲存並重新生成語音" }).click();
  await expect(
    card.getByText("已達今日 AI 語音字數上限，改用瀏覽器語音。"),
  ).toBeVisible();
  await expect(card.locator("[data-reading-body]")).toHaveText(
    "おはようございます。追記です。",
  );
  expect(synthesized).toEqual([true]);

  await page.reload();
  await expect(history.getByText("おはようございます。追記です。")).toBeVisible();
});

async function stopPlayback(page: Page) {
  const stop = page.getByRole("button", { name: "停止" });
  if (await stop.isEnabled()) await stop.click();
}

async function shot(page: Page, name: string) {
  const testInfo = test.info();
  await page.addStyleTag({
    content: "nextjs-portal, .fixed.inset-x-0.bottom-0 { display: none !important; }",
  });
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  for (const viewport of [
    { label: "mobile", width: 390, height: 844 },
    { label: "desktop", width: 1280, height: 800 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await history.scrollIntoViewIfNeeded();
    await history.screenshot({
      path: testInfo.outputPath(`read-history-${name}-${viewport.label}.png`),
    });
  }
}

test("a new passage does not inherit the reopened record title", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `fresh-title-${Date.now()}@example.com`);
  await page.goto("/shadowing");
  await page.getByLabel("朗讀文字").fill("最初の文章です。");
  await page.getByLabel("標題（選填）").fill("前のタイトル");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  await expect(history.getByText("前のタイトル", { exact: true })).toBeVisible();
  await history.getByRole("button", { name: "重播" }).click();
  await page.getByLabel("朗讀文字").fill("新しい文章です。");
  await expect(page.getByLabel("標題（選填）")).toHaveValue("");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await expect(history.locator('[data-reading-title="未命名朗讀"]')).toContainText(
    "新しい文章です。",
  );
  await page.reload();
  await expect(history.locator('[data-reading-title="前のタイトル"]')).toContainText(
    "最初の文章です。",
  );
});

test("clears a replayed passage and renames a card with visible buttons", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `clear-${Date.now()}@example.com`);
  await page.goto("/shadowing");

  const title = page.getByLabel("標題（選填）");
  const script = page.getByLabel("朗讀文字");
  const clear = page.getByRole("button", { name: "清空", exact: true });
  await expect(clear).toBeDisabled();

  await title.fill("朝");
  await script.fill("おはようございます。");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  const history = page.getByRole("region", { name: "朗讀紀錄" });
  await expect(history.getByText("朝", { exact: true })).toBeVisible();
  await stopPlayback(page);

  await history.getByRole("button", { name: "重播" }).click();
  await expect(script).toHaveValue("おはようございます。");
  await clear.click();
  await expect(script).toHaveValue("");
  await expect(title).toHaveValue("");
  await expect(page.getByRole("button", { name: "播放", exact: true })).toBeDisabled();
  await expect(script).toBeFocused();
  await script.fill("別の文章です。");
  await expect(title).toHaveValue("");

  const card = history.locator("[data-reading-title='朝']");
  await card.getByRole("button", { name: "重新命名", exact: true }).click();
  await card.getByLabel("朗讀標題").fill("朝の挨拶");
  await card.getByRole("button", { name: "取消", exact: true }).click();
  await expect(history.getByText("朝", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "重新命名", exact: true }).click();
  await card.getByLabel("朗讀標題").fill("朝の挨拶");
  await card.getByRole("button", { name: "儲存標題", exact: true }).click();
  const renamed = history.locator("[data-reading-title='朝の挨拶']");
  await expect(renamed.getByLabel("朗讀標題")).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("region", { name: "朗讀紀錄" }).getByText("朝の挨拶"),
  ).toBeVisible();
});
