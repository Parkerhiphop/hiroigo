import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { formatHistoryDay } from "../src/lib/lookup/history-rules";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const input = (page: Page) => page.getByLabel("日文", { exact: true });
const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const texts = (page: Page) => rows(page).locator('[lang="ja"].line-clamp-2');

test("records lookups, filters by kind, and replays words and long input", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = `r7-flow-${randomUUID()}@example.com`;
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
  const cards = [
    { type: "vocab", lemma: "試験", reading: "しけん" },
    { type: "vocab", lemma: "諦める", reading: "あきらめる" },
    { type: "grammar", pattern: "〜わけにはいかない" },
  ];
  expect(
    (
      await admin.from("card").insert(
        cards.map((card, index) => ({
          ...card,
          user_id,
          deck_id: deck.data!.id,
          dedupe_key: `r7-flow-${index}`,
        })),
      )
    ).error,
  ).toBeNull();

  for (const query of ["試験", "諦める", "わけにはいかない"]) {
    await page.goto("/");
    await input(page).fill(query);
    await page.getByRole("option", { name: new RegExp(query) }).click();
    await expect(page).toHaveURL(/\/cards\/[a-f\d-]+\?from=%2F$/);
  }

  const first = "試験を諦めるわけにはいかない。";
  const second = "私は昨日、映画を見ましたでした。";
  const third = "ぐだぐだしてる場合じゃない。";
  const long = "日本語の文章を読みます。".repeat(21);
  for (const sentence of [first, second, third, long]) {
    await page.goto("/");
    await input(page).fill(sentence);
    await page.getByRole("button", { name: "送出", exact: true }).click();
    await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
  }

  await page.goto("/");
  const recent = page.getByRole("region", { name: "最近查詢" });
  await expect(recent.getByRole("listitem")).toHaveCount(5);
  const recentText = recent.getByText(long, { exact: true });
  await expect(recentText).toHaveAttribute("lang", "ja");
  await expect(recentText).toHaveCSS("font-family", /Hiragino Sans/);
  await shotPair(page, "r7-home");
  await recent.getByRole("link", { name: "看全部" }).click();
  await expect(page).toHaveURL("/history");
  await expect(page.getByRole("heading", { name: "查詢紀錄", level: 1 })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "主要導覽" })
      .getByRole("link", { name: "輸入" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "今天", exact: true })).toHaveCount(1);
  await expect(texts(page)).toHaveCount(7);
  await expect(texts(page).nth(0)).toHaveText(long);
  await expect(texts(page).nth(1)).toHaveText(third);
  await expect(texts(page).nth(2)).toHaveText(second);
  await expect(texts(page).nth(3)).toHaveText(first);
  await expect(page.getByText("查 1", { exact: true })).toHaveCount(7);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const longText = texts(page).first();
  await expect(longText).toHaveAttribute("lang", "ja");
  await expect(longText).toHaveCSS("font-family", /Hiragino Sans/);
  await expect(longText).toHaveCSS("-webkit-line-clamp", "2");
  await expect(longText).toHaveCSS("overflow-wrap", "anywhere");
  const { height, lineHeight } = await longText.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
  }));
  expect(height).toBeCloseTo(2 * lineHeight, 0);

  for (const [kind, label, count] of [
    ["vocab", "單字", 2],
    ["input", "解析", 4],
    ["grammar", "文法", 1],
  ] as const) {
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(`/history?kind=${kind}`);
    await page.reload();
    await expect(rows(page)).toHaveCount(count);
    await expect(rows(page).getByText(label, { exact: true })).toHaveCount(count);
  }
  await page.getByRole("link", { name: "全部", exact: true }).click();
  await expect(page).toHaveURL("/history");
  await expect(rows(page)).toHaveCount(7);

  await rows(page)
    .filter({ has: page.getByText("諦める", { exact: true }) })
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/" && url.searchParams.get("q") === "諦める",
  );
  await expect(input(page)).toHaveValue("諦める");
  await expect(page.getByRole("option", { name: /諦める/ })).toBeVisible();

  await page.goto("/history?kind=input");
  await rows(page).first().getByRole("link").click();
  await expect(input(page)).toHaveValue(long);
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
});

test("pages through tied timestamps, groups Tokyo days and hides foreign rows", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = `r7-page-${randomUUID()}@example.com`;
  await signIn(page, email);
  const user_id = await userIdByEmail(email);
  const admin = adminClient();
  const yesterday = new Date(Date.now() - 86_400_000);
  const older = new Date(Date.now() - 3 * 86_400_000);
  const names = Array.from({ length: 120 }, (_, index) => `単語${index + 1}`);
  const idPrefix = randomUUID().slice(0, 24);
  const data = names.map((lemma_key, index) => ({
    id: idPrefix + String(index + 1).padStart(12, "0"),
    user_id,
    lemma_key,
    reading_key: "たんご",
    last_looked_up_at: (index < 110 ? yesterday : older).toISOString(),
    lookup_count: index === 0 ? 2 : 1,
  }));
  expect((await admin.from("word_lookup").insert(data.reverse())).error).toBeNull();
  const foreign = await admin.auth.admin.createUser({
    email: `r7-other-${randomUUID()}@example.com`,
    email_confirm: true,
  });
  expect(foreign.error).toBeNull();
  const foreignId = foreign.data.user!.id;
  try {
    expect(
      (
        await admin.from("word_lookup").insert({
          user_id: foreignId,
          lemma_key: "秘密",
          reading_key: "ひみつ",
        })
      ).error,
    ).toBeNull();

    await page.goto("/history");
    await expect(texts(page)).toHaveText(names.slice(0, 50));
    await expect(rows(page).first()).toContainText("查 2");
    await expect(page.getByRole("heading", { name: "昨天", exact: true })).toHaveCount(1);
    const more = page.getByRole("button", { name: "載入更多" });
    await expect(more).toBeVisible();
    await shotPair(page, "r7-list");
    await more.click();
    await expect(texts(page)).toHaveText(names.slice(0, 100));
    await expect(page.getByRole("heading", { name: "昨天", exact: true })).toHaveCount(1);
    await more.click();
    await expect(texts(page)).toHaveText(names);
    await expect(page.getByRole("heading", { name: "昨天", exact: true })).toHaveCount(1);
    await expect(
      page.getByRole("heading", {
        name: formatHistoryDay(older.toISOString(), new Date()),
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText("沒有更早的紀錄了")).toBeVisible();
    await expect(more).toHaveCount(0);
    await expect(page.getByText("秘密")).toHaveCount(0);

    await page.getByRole("link", { name: "文法", exact: true }).click();
    await expect(page.getByText("這個種類還沒有紀錄")).toBeVisible();
    await expect(page.getByRole("link", { name: "全部", exact: true })).toBeVisible();
  } finally {
    await admin.auth.admin.deleteUser(foreignId);
  }
});

test("shows an empty history and links back to input", async ({ page }) => {
  await signIn(page, `r7-empty-${randomUUID()}@example.com`);
  await expect(page.getByRole("link", { name: "看全部" })).toHaveCount(0);
  await page.goto("/history");
  await expect(
    page.getByText("還沒有查詢紀錄。在輸入頁查一個字，就會出現在這裡。"),
  ).toBeVisible();
  await shotPair(page, "r7-empty");
  await page.getByRole("link", { name: "去查字" }).click();
  await expect(page).toHaveURL("/");
});
