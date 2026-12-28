import { expect, test, type Page } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

async function seedCards(email: string, cards: { lemma: string; tags?: string[] }[]) {
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const deck = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  if (deck.error) throw deck.error;
  const { error } = await admin.from("card").insert(
    cards.map((card, index) => ({
      user_id: userId,
      deck_id: deck.data.id,
      type: "vocab" as const,
      lemma: card.lemma,
      reading: "よみ",
      meaning_zh: `意思${index}`,
      dedupe_key: `r5-${card.lemma}`,
      tags: card.tags ?? [],
      created_at: new Date(Date.now() - (cards.length - index) * 1000).toISOString(),
    })),
  );
  if (error) throw error;
  return userId;
}

function row(page: Page, lemma: string) {
  return page.locator("li").filter({
    has: page.getByRole("heading", { name: lemma, exact: true }),
  });
}

test("tags cards in bulk, filters them, and reviews only that tag", async ({ page }) => {
  test.setTimeout(150_000);
  const email = `r5-${Date.now()}@example.com`;
  await signIn(page, email);
  const userId = await seedCards(email, [
    { lemma: "志望動機", tags: ["anki", "單字書::N2"] },
    { lemma: "御社" },
    { lemma: "長所" },
    { lemma: "諦める" },
  ]);

  // Level from the Anki deck tag; system tags are not shown as user tags.
  await page.goto("/cards");
  await expect(row(page, "志望動機").getByText("N2", { exact: true })).toBeVisible();
  await expect(row(page, "志望動機").getByText("anki", { exact: true })).toHaveCount(0);
  await expect(row(page, "御社").getByText(/^N\d$/)).toHaveCount(0);

  // Change the level on the detail page.
  await page.getByRole("heading", { name: "志望動機", exact: true }).click();
  await expect(page).toHaveURL(/\/cards\/[0-9a-f-]{36}/);
  const meta = page.getByRole("region", { name: "N 級與標籤" });
  await meta.getByLabel("N 級").selectOption("3");
  await expect(
    page
      .locator("header")
      .filter({ hasText: "志望動機" })
      .getByText("N3", { exact: true }),
  ).toBeVisible();
  await page.goto("/cards");
  await expect(row(page, "志望動機").getByText("N3", { exact: true })).toBeVisible();

  // Bulk-tag three cards.
  await page.getByRole("button", { name: "選取" }).click();
  for (const lemma of ["志望動機", "御社", "長所"]) {
    await page.getByRole("checkbox", { name: `選取：${lemma}` }).check();
  }
  await expect(page.getByText("已選 3 張")).toBeVisible();
  const bar = page
    .getByRole("region", { name: "選取工具列" })
    .getByRole("region", { name: "標籤", exact: true });
  await bar.getByRole("textbox").fill("長".repeat(41));
  await bar.getByRole("textbox").press("Enter");
  await expect(bar.getByRole("alert")).toHaveText("標籤最多 40 字。");
  await bar.getByRole("textbox").fill("面試");
  await shotPair(page, "r5-tag-bar");
  await bar.getByRole("textbox").press("Enter");
  await expect(page.getByText("已為 3 張卡加上「面試」")).toBeVisible();
  for (const lemma of ["志望動機", "御社", "長所"]) {
    await expect(row(page, lemma).getByText("面試", { exact: true })).toBeVisible();
  }
  await expect(row(page, "諦める").getByText("面試", { exact: true })).toHaveCount(0);
  await shotPair(page, "r5-tagged");
  await page.getByRole("button", { name: "完成" }).click();

  // Tag filter, combined with the level filter.
  await page.getByRole("combobox", { name: "標籤" }).selectOption("面試");
  await expect(page.getByText("符合 3 張")).toBeVisible();
  await page.getByRole("combobox", { name: "N 級" }).selectOption("3");
  await expect(page.getByText("符合 1 張")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "志望動機", exact: true }),
  ).toBeVisible();

  // Focused review: every card in the tag, including ones not due.
  await page.goto("/review");
  const focus = page.getByRole("region", { name: "重點複習" });
  await expect(focus.getByRole("link", { name: /面試.*0 到期 \/ 3 張/ })).toBeVisible();
  await shotPair(page, "r5-review-home");
  await focus.getByRole("link", { name: /面試/ }).click();
  await expect(page.getByRole("heading", { name: "重點複習：面試" })).toBeVisible();
  await shotPair(page, "r5-focus-scope");
  await page.getByRole("button", { name: /開始：全部練一輪（3 張）/ }).click();
  const reviewed: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const front = page.locator("article p.text-4xl");
    reviewed.push(((await front.textContent()) ?? "").trim());
    await page.getByRole("button", { name: /顯示答案/ }).click();
    await page.getByRole("button", { name: /簡單/ }).click();
  }
  expect(reviewed.sort()).toEqual(["御社", "志望動機", "長所"].sort());
  await expect(page.getByRole("heading", { name: "重點複習：面試 完成" })).toBeVisible();

  // Those reviews count: the main queue only has the untagged card left.
  const states = await adminClient()
    .from("review_state")
    .select("card_id")
    .eq("user_id", userId);
  expect(states.data).toHaveLength(3);
  await page.goto("/review");
  await expect(page.getByRole("button", { name: "開始複習（1 張）" })).toBeVisible();

  // An empty tag explains how to add cards.
  await page.goto(`/review?${new URLSearchParams({ tag: "旅行" })}`);
  await expect(page.getByText("這個範圍還沒有卡片")).toBeVisible();
});

test("select all matching tags every card in the filter, not only the page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `r5-all-${Date.now()}@example.com`;
  await signIn(page, email);
  const userId = await seedCards(
    email,
    Array.from({ length: 32 }, (_, index) => ({ lemma: `語${index}` })),
  );
  await page.goto("/cards");
  await page.getByRole("button", { name: "選取" }).click();
  await page.getByRole("button", { name: "選取全部 32 張符合的卡片" }).click();
  await expect(page.getByText("已選 32 張")).toBeVisible();
  const toolbar = page.getByRole("region", { name: "選取工具列" });
  await toolbar.getByRole("textbox", { name: "其他標籤" }).fill("大量");
  await toolbar.getByRole("textbox", { name: "其他標籤" }).press("Enter");
  const confirm = toolbar.getByRole("group", { name: "確認加標籤" });
  await expect(confirm).toContainText("要為 32 張卡加上「大量」嗎？");
  await confirm.getByRole("button", { name: "加上" }).dblclick();
  await expect(toolbar.getByRole("button", { name: "復原" })).toHaveCount(0);
  await expect(page.getByText("已為 32 張卡加上「大量」")).toBeVisible();
  const { count } = await adminClient()
    .from("card")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .contains("tags", ["大量"]);
  expect(count).toBe(32);

  // 全選這一頁 picks the 30 cards on this page only.
  await page.getByRole("button", { name: "全選這一頁" }).click();
  await expect(page.getByText("已選 30 張")).toBeVisible();
});

test.describe("tag right after creating a card from the dictionary", () => {
  const writing = "面接鯨";
  const entry = {
    jmdict_seq: 999_100_001,
    kanji: [writing],
    kana: ["めんせつくじら"],
    common: false,
    senses: [{ pos: ["n"], gloss: ["interview whale"] }],
  };

  test.beforeAll(async () => {
    const { error } = await adminClient()
      .from("dict_entry")
      .upsert([entry], { onConflict: "jmdict_seq", ignoreDuplicates: true });
    expect(error).toBeNull();
  });

  test.afterAll(async () => {
    await adminClient().from("dict_entry").delete().eq("jmdict_seq", entry.jmdict_seq);
  });

  test("the most recent tag is one tap away", async ({ page }) => {
    test.setTimeout(120_000);
    const email = `r5-input-${Date.now()}@example.com`;
    await signIn(page, email);
    const userId = await seedCards(email, [{ lemma: "御社", tags: ["面試"] }]);
    await page.goto("/");
    await page.getByRole("textbox", { name: "日文" }).fill(writing);
    const add = page.getByRole("button", { name: `加入卡片：${writing}`, exact: true });
    await expect(add).toHaveCount(1);
    await add.click();
    await expect(page.getByText("✓ 已加入")).toBeVisible();
    const bar = page.getByRole("main").getByRole("region", { name: "標籤", exact: true });
    const recent = bar.getByRole("button", { name: "面試", exact: true });
    await expect(recent).toBeVisible();
    await recent.click();
    await expect(bar.getByRole("button", { name: "移除標籤：面試" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("card")
          .select("tags")
          .eq("user_id", userId)
          .eq("lemma", writing)
          .single();
        return data?.tags;
      })
      .toEqual(["面試"]);
  });
});
