import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";
import { finishUtterance, installSpeechMock } from "./helpers/speech";

const tabs = ["輸入", "複習", "跟讀", "卡片", "就活"];

test("shows five ordered tabs and preserves the permanent shortcuts", async ({
  page,
}) => {
  await signIn(page, `r1-nav-${randomUUID()}@example.com`);
  for (const [oldPath, destination] of [
    ["/analyze", "/"],
    ["/assistant", "/?mode=ja"],
    ["/conversation", "/?mode=chat"],
    ["/read", "/shadowing"],
  ]) {
    const response = await page.request.get(oldPath, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    const location = new URL(response.headers().location, page.url());
    expect(location.pathname + location.search).toBe(destination);
    await page.goto(oldPath);
    await expect(page).toHaveURL((url) => url.pathname + url.search === destination);
    const mode = destination.endsWith("=ja")
      ? "日文怎麼說"
      : destination.endsWith("=chat")
        ? "對話"
        : null;
    if (mode)
      await expect(page.getByRole("button", { name: mode })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
  }
  await expect(page.getByRole("heading", { name: "跟讀" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "今天想查什麼？" })).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const nav = page.getByRole("navigation", { name: "主要導覽" });
    await expect(nav.getByRole("link")).toHaveText(tabs);
    await expect(page.getByRole("link", { name: "設定" })).toBeVisible();
    const box = (await nav.boundingBox())!;
    if (width === 390) expect(box.y).toBeGreaterThan(800);
    else expect(box.width).toBeLessThan(320);
  }
  await shotPair(page, "r1-input");
});

test("shows inactive modes, review, recent replay, and offline input", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const email = `r1-input-${randomUUID()}@example.com`;
  await signIn(page, email);
  await page.goto("/?mode=unknown");
  await expect(page.getByRole("button", { name: "解析日文" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: "最近查詢" })).toHaveCount(0);
  await expect(page.getByText("今天沒有要複習的卡片")).toBeVisible();
  const input = page.getByLabel("日文", { exact: true });
  const sentence = "私は昨日、映画を見ましたでした。";
  await input.fill(sentence);
  await page.getByRole("button", { name: "日文怎麼說" }).click();
  await expect(page.getByText("這個模式會在之後的版本開放")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "翻成日文" })).toBeVisible();
  await page.getByRole("button", { name: "對話" }).click();
  await expect(page.getByText("這個模式會在之後的版本開放")).toBeVisible();
  await expect(page.getByRole("button", { name: "送出", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "解析日文" }).click();
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText(`解析完成：${sentence}`)).toBeVisible();

  await page.reload();
  const recent = page.getByRole("region", { name: "最近查詢" });
  // A repeat lookup within 5 minutes keeps its place (S3.5e), so the AI pass
  // over the same sentence does not move it above 生物.
  const replay = recent.getByRole("button").filter({ hasText: sentence });
  await expect(replay).toHaveCount(1);
  await replay.click();
  await expect(input).toHaveValue(sentence);
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();

  const admin = adminClient();
  const user_id = await userIdByEmail(email);
  const deck = await admin
    .from("deck")
    .update({ new_per_day: 7 })
    .eq("user_id", user_id)
    .eq("is_default", true)
    .select("id")
    .single();
  expect(deck.error).toBeNull();
  const card = await admin
    .from("card")
    .insert({
      user_id,
      deck_id: deck.data!.id,
      dedupe_key: "r1-due",
      type: "vocab",
      lemma: "都合",
      reading: "つごう",
    })
    .select("id")
    .single();
  expect(card.error).toBeNull();
  expect(
    (
      await admin.from("review_state").insert({
        user_id,
        card_id: card.data!.id,
        template: "recognition",
        due: "2020-01-01T00:00:00Z",
        state: 2,
        stability: 2,
        difficulty: 5,
        elapsed_days: 1,
        scheduled_days: 1,
        reps: 1,
        lapses: 0,
        learning_steps: 0,
        fsrs_version: "5",
      })
    ).error,
  ).toBeNull();
  await page.reload();
  const review = page.getByRole("region", { name: "今日複習" });
  await expect(review).toContainText("1 張到期");
  await expect(review).toContainText("0 張新卡");
  await review.getByRole("link", { name: "開始複習" }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByText("新卡（上限 7）")).toBeVisible();
  await expect(page.getByText("到期", { exact: true }).locator("..")).toContainText("1");
  await page.goto("/");
  await expect(review).toBeVisible();
  await context.setOffline(true);
  try {
    await input.fill(sentence);
    await expect(page.getByText("目前離線，連線後才能查詢")).toBeVisible();
    await expect(page.getByRole("button", { name: "送出", exact: true })).toBeDisabled();
    await expect(review).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test("filters and pages the card library, shows card details, and rejects another user's card", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = `r1-cards-${randomUUID()}@example.com`;
  await installSpeechMock(page);
  await signIn(page, email);
  const admin = adminClient();
  const user_id = await userIdByEmail(email);
  const deck = await admin
    .from("deck")
    .select("id")
    .eq("user_id", user_id)
    .eq("is_default", true)
    .single();
  expect(deck.error).toBeNull();
  const source = await admin
    .from("source")
    .insert({ user_id, kind: "analyze", raw_input: "都合", ai_output: {} })
    .select("id")
    .single();
  expect(source.error).toBeNull();
  const cards = await admin
    .from("card")
    .insert([
      {
        user_id,
        deck_id: deck.data!.id,
        dedupe_key: "r1-vocab",
        type: "vocab",
        lemma: "都合",
        reading: "つごう",
        meaning_zh: "方便 AbC",
        source_id: null,
        pattern: null,
        tags: ["anki", "單字書"],
      },
      {
        user_id,
        deck_id: deck.data!.id,
        dedupe_key: "r1-grammar",
        type: "grammar",
        lemma: null,
        reading: null,
        meaning_zh: "視都合調整",
        source_id: source.data!.id,
        pattern: "〜によって",
        tags: [],
      },
    ])
    .select("id, type");
  expect(cards.error).toBeNull();
  const vocabId = cards.data!.find((card) => card.type === "vocab")!.id;
  expect(
    (
      await admin.from("card_context").insert({
        user_id,
        card_id: vocabId,
        snippet: "都合が悪い。",
        translation: "不方便。",
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await admin.from("word_lookup").insert({
        user_id,
        card_id: vocabId,
        lemma_key: "都合",
        reading_key: "つごう",
        lookup_count: 3,
      })
    ).error,
  ).toBeNull();
  const batch = await admin
    .from("import_batch")
    .insert({
      user_id,
      source: "anki",
      filename: "words.apkg",
      mapping: { decks: ["單字書"] },
    })
    .select("id")
    .single();
  expect(batch.error).toBeNull();
  expect(
    (
      await admin.from("anki_import_note").insert({
        user_id,
        anki_guid: "r1-anki",
        anki_note_id: 1,
        batch_id: batch.data!.id,
        card_id: vocabId,
      })
    ).error,
  ).toBeNull();

  await page.goto("/cards");
  await expect(page.getByRole("link", { name: "匯入紀錄" })).toHaveAttribute(
    "href",
    "/cards/imports",
  );
  const search = page.getByRole("searchbox", { name: "搜尋卡片", exact: true });
  await search.fill("都合");
  await search.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /^符合 2 張$/ })).toBeVisible();
  await page.getByRole("link", { name: "文法", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^符合 1 張$/ })).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue("都合");
  await expect(page.getByRole("link", { name: "文法", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("解析收藏");
  await page.getByRole("link", { name: "全部", exact: true }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("type"));
  await page
    .getByRole("combobox", { name: "來源", exact: true })
    .selectOption({ label: "單字書" });
  await expect(page).toHaveURL((url) => url.searchParams.get("source") === "anki:單字書");
  await expect(page.getByRole("status").filter({ hasText: /^符合 1 張$/ })).toBeVisible();
  await search.fill("ａｂｃ");
  await search.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === "ａｂｃ");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("都合");
  await shotPair(page, "r1-cards");
  await page.getByRole("link", { name: /都合/ }).click();
  await expect(page).toHaveURL(new RegExp(`/cards/${vocabId}(?:\\?|$)`));
  for (const value of [
    "つごう",
    "方便 AbC",
    "查 3",
    "都合が悪い。",
    "單字書",
    "已複習 0 次",
  ]) {
    await expect(
      page.getByText(value, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "發音", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __spokenTexts?: string[] }).__spokenTexts,
      ),
    )
    .toContain("つごう");
  await finishUtterance(page);
  await shotPair(page, "r1-card-detail");
  await expect(page.getByRole("button", { name: /跟讀/ })).toHaveCount(0);
  await expect(
    page
      .getByRole("main")
      .locator("header")
      .getByRole("button", { name: "編輯", exact: true }),
  ).toBeVisible();

  await page.goto("/cards?q=missing-r1");
  await expect(page.getByText("沒有符合「missing-r1」的卡片")).toBeVisible();
  await page.getByRole("link", { name: "在輸入分頁查" }).click();
  await expect(page.getByLabel("日文", { exact: true })).toHaveValue("missing-r1");

  const filler = Array.from({ length: 31 }, (_, index) => ({
    user_id,
    deck_id: deck.data!.id,
    type: "vocab",
    lemma: `頁分け${index}`,
    reading: "ページわけ",
    dedupe_key: `r1-page-${index}`,
  }));
  expect((await admin.from("card").insert(filler)).error).toBeNull();
  await page.goto("/cards?q=ページわけ&source=manual");
  await expect(
    page.getByRole("status").filter({ hasText: /^符合 31 張$/ }),
  ).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(30);
  await page.getByRole("link", { name: "下一頁" }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("page") === "2");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(
    page.getByRole("status").filter({ hasText: /^符合 31 張$/ }),
  ).toBeVisible();

  const foreign = await admin.auth.admin.createUser({
    email: `r1-other-${randomUUID()}@example.com`,
    email_confirm: true,
  });
  expect(foreign.error).toBeNull();
  const foreignId = foreign.data.user!.id;
  try {
    const otherDeck = await admin
      .from("deck")
      .select("id")
      .eq("user_id", foreignId)
      .eq("is_default", true)
      .single();
    expect(otherDeck.error).toBeNull();
    const other = await admin
      .from("card")
      .insert({
        user_id: foreignId,
        deck_id: otherDeck.data!.id,
        type: "vocab",
        lemma: "秘密",
        reading: "ひみつ",
        dedupe_key: "r1-foreign",
      })
      .select("id")
      .single();
    expect(other.error).toBeNull();
    expect((await page.goto(`/cards/${other.data!.id}`))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "找不到這個頁面" })).toBeVisible();
    await expect(page.getByText("秘密")).toHaveCount(0);
  } finally {
    await admin.auth.admin.deleteUser(foreignId);
  }
});
