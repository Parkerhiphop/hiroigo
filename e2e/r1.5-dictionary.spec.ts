import { expect, test } from "@playwright/test";

import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const fixture = [
  ["忖度", "そんたく", "n", "surmise"],
  ["食べる", "たべる", "v1", "to eat"],
  ["失敗測試", "しっぱい", "n", "failure test"],
  ["散歩", "さんぽ", "n", "walk"],
  ["読書", "どくしょ", "n", "reading"],
  ["山道", "やまみち", "n", "mountain path"],
  ["日差し", "ひざし", "n", "sunlight"],
  ["花火", "はなび", "n", "fireworks"],
  ["鉛筆", "えんぴつ", "n", "pencil"],
  ["白紙", "はくし", "n", "blank paper"],
  ["雲海", "うんかい", "n", "sea of clouds"],
  ["朝露", "あさつゆ", "n", "morning dew"],
  ["飛ぶ", "とぶ", "v5b", "to fly"],
  ["泳ぐ", "およぐ", "v5g", "to swim"],
  ["座る", "すわる", "v5r", "to sit"],
  ["静か", "しずか", "adj-na", "quiet"],
  ["細い", "ほそい", "adj-i", "thin"],
  ["新しい", "あたらしい", "adj-i", "new"],
  ["窓辺", "まどべ", "n", "by the window"],
  ["潮風", "しおかぜ", "n", "sea breeze"],
].map(([writing, reading, pos, gloss], index) => ({
  // Reserve a range outside JMdict for synthetic entries.
  jmdict_seq: 999_000_000 + index,
  kanji: index === 0 ? [writing, "忖測"] : [writing],
  kana: [reading],
  common: index < 2,
  senses: [{ pos: [pos], gloss: [gloss] }],
}));

test.describe("JMdict lookup", () => {
  let insertedIds: string[] = [];

  test.beforeAll(async () => {
    const { data, error } = await adminClient()
      .from("dict_entry")
      .upsert(fixture, { onConflict: "jmdict_seq", ignoreDuplicates: true })
      .select("id");
    expect(error).toBeNull();
    insertedIds = data?.map(({ id }) => id) ?? [];
  });

  test.afterAll(async () => {
    if (!insertedIds.length) return;
    const { error } = await adminClient()
      .from("dict_entry")
      .delete()
      .in("id", insertedIds);
    expect(error).toBeNull();
  });

  test("looks up JMdict, creates cards, and falls back to manual entry or AI", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, `dictionary-${Date.now()}@example.com`);
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "日文" });
    const add = (writing: string) => {
      const buttons = page.getByRole("button", { name: `加入卡片：${writing}` });
      return writing === "忖度"
        ? page
            .locator("form")
            .filter({ has: page.getByText("surmise", { exact: true }) })
            .getByRole("button", { name: "加入卡片：忖度" })
        : buttons.first();
    };

    await expect(
      page.getByRole("link", { name: "辭典 JMdict（EDRDG，CC BY-SA 4.0）" }),
    ).toHaveAttribute("href", "https://www.edrdg.org/edrdg/license.html");
    await page.request.get("/api/e2e/ai-calls?reset=1");
    // Warm up the route before timing the typeahead.
    await input.fill("散歩");
    await expect(add("散歩")).toBeVisible();
    await input.fill("忖度");
    await expect(add("忖度")).toBeVisible({ timeout: 1_000 });
    await expect(page.getByText("そんたく", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/名詞.*surmise/).first()).toBeVisible();
    await expect(page.getByText("常用", { exact: true }).first()).toBeVisible();
    expect(await (await page.request.get("/api/e2e/ai-calls")).json()).toMatchObject({
      calls: 0,
    });
    await shotPair(page, "dictionary-hit");
    await add("忖度").click();
    await expect(page.getByText("✓ 已加入")).toBeVisible();
    await shotPair(page, "dictionary-added");
    await page.getByRole("link", { name: "查看卡片" }).click();
    await expect(page.getByRole("heading", { name: "忖度", exact: true })).toBeVisible();
    await expect(page.getByText("揣測、體察（別人的意思）")).toBeVisible();
    await expect(page.getByText("相手の意向を忖度した。", { exact: true })).toBeVisible();
    await expect(page.getByText("查 1")).toBeVisible();

    await page.goto("/cards");
    await page.getByRole("searchbox").fill("忖度");
    await expect(page.getByRole("heading", { name: "忖度", exact: true })).toBeVisible();
    await page.goto("/");
    await input.fill("忖度");
    await expect(page.getByRole("option", { name: /忖度/ })).toBeVisible();
    await expect(add("忖度")).toHaveCount(0);

    // An alternate spelling reaches the same dictionary entry without matching the saved lemma.
    await input.fill("忖測");
    await add("忖測").click();
    await expect(page.getByText("已經有這張卡")).toBeVisible();
    await expect(page.getByRole("link", { name: "查看", exact: true })).toHaveAttribute(
      "href",
      /\/cards\/[\w-]+\?from=%2F$/,
    );

    await input.fill("食べた");
    await expect(add("食べる")).toBeVisible();
    await expect(page.getByText(/已轉成辭書形/)).toBeVisible();

    await input.fill("失敗測試");
    await add("失敗測試").click();
    await expect(page.getByLabel("寫法", { exact: true })).toHaveValue("失敗測試");
    await expect(page.getByLabel("讀音", { exact: true })).toHaveValue("しっぱい");
    await expect(page.getByLabel("中文意思", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("中文意思", { exact: true })).toHaveAttribute(
      "placeholder",
      "failure test",
    );
    await shotPair(page, "dictionary-manual");
    // R1.6 acceptance 10: the AI-failure form is the manual form with Google Translate.
    await page.getByLabel("例句（選填）", { exact: true }).fill("試験に失敗した。");
    await page.getByRole("button", { name: "Google 翻譯" }).click();
    await expect(page.getByLabel("中文意思", { exact: true })).toHaveValue(
      "【譯】失敗測試",
    );
    await expect(page.getByLabel("例句中文（選填）", { exact: true })).toHaveValue(
      "【譯】試験に失敗した。",
    );
    await page.getByRole("button", { name: "新增卡片" }).click();
    await expect(page.getByText("✓ 已加入")).toBeVisible();

    await input.fill("ぬぺぽぴ");
    await expect(page.getByText("沒有符合的卡片，字典也查不到")).toBeVisible();
    await expect(page.getByRole("button", { name: "送出", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "用 AI 解析", exact: true }).click();
    await page.getByRole("button", { name: "收藏：ぬぺぽぴ" }).click();
    await expect(page.getByText("✓ 已收藏")).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await shotPair(page, "dictionary-ai-saved");
  });
});

test("home counts the same new cards as review and shows the empty state", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `dictionary-review-${Date.now()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: deck, error: deckError } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .single();
  expect(deckError).toBeNull();
  const home = page.getByRole("region", { name: "今日複習" });
  await page.goto("/");
  await expect(home).toContainText("今天沒有要複習的卡片");
  await shotPair(page, "review-home-empty");
  const cards = fixture.slice(3, 15).map(({ kanji: [lemma], kana: [reading] }) => ({
    type: "vocab" as const,
    lemma,
    reading,
    meaning_zh: "測試",
    user_id: userId,
    deck_id: deck!.id,
    dedupe_key: dedupeKeyForCard({ type: "vocab", lemma, reading }),
  }));
  expect((await admin.from("card").insert(cards)).error).toBeNull();
  await page.reload();
  await expect(home).toContainText("0 張到期 · 10 張新卡");
  await expect(home).not.toContainText("新卡上限");
  await shotPair(page, "review-home-new");
  await home.getByRole("link", { name: "開始複習" }).click();
  const start = page.getByRole("button", { name: "開始複習（10 張）" });
  await expect(start).toBeVisible();
  await start.click();
  for (let count = 0; count < 10; count += 1) {
    await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
    await page.getByRole("button", { name: /簡單/ }).click();
  }
  await expect(page.getByRole("heading", { name: "今天複習完了" })).toBeVisible();
  await expect(page.getByText("已同步")).toBeVisible();
  await page.goto("/");
  await expect(home).toContainText("今天沒有要複習的卡片");
});
