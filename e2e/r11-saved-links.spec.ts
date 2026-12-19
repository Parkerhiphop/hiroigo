import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { dedupeKeyForCard, type DedupeInput } from "../src/lib/cards/dedupe";
import { INPUT_KEY, SOURCE_KEY } from "../src/lib/lookup/history-rules";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const row = (page: Page, text: string) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: text });

test("history opens single cards, filtered library, and unsaved queries", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = `r11-history-${randomUUID()}@example.com`;
  await signIn(page, email);
  const user_id = await userIdByEmail(email);
  const admin = adminClient();
  const deck = await admin
    .from("deck")
    .select("id")
    .eq("user_id", user_id)
    .eq("is_default", true)
    .single();
  expect(deck.error).toBeNull();

  async function createCard(card: DedupeInput) {
    const { data, error } = await admin
      .from("card")
      .insert({
        ...card,
        user_id,
        deck_id: deck.data!.id,
        dedupe_key: dedupeKeyForCard(card),
        meaning_zh: "意思",
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    return data!.id;
  }
  const single = await createCard({ type: "vocab", lemma: "梅雨", reading: "つゆ" });
  await createCard({ type: "vocab", lemma: "生", reading: "なま" });
  await createCard({ type: "vocab", lemma: "生", reading: "せい" });
  const sentence = "雨が降りそうだから傘を持っていこう。";
  const sentenceId = await createCard({ type: "sentence", text: sentence });
  const long = "日本語の文章を読みます。".repeat(21);
  const longId = await createCard({ type: "sentence", text: long });
  const source = await admin
    .from("source")
    .insert({ user_id, kind: "analyze", raw_input: long, ai_output: {} })
    .select("id")
    .single();
  expect(source.error).toBeNull();
  const unsavedSentence = "明日は晴れるかな。";
  expect(
    (
      await admin.from("word_lookup").insert(
        [
          { lemma_key: "梅雨", reading_key: "つゆ" },
          { lemma_key: "生", reading_key: "" },
          { lemma_key: "直前", reading_key: "ちょくぜん" },
          { lemma_key: sentence, reading_key: INPUT_KEY },
          { lemma_key: source.data!.id, reading_key: SOURCE_KEY },
          { lemma_key: unsavedSentence, reading_key: INPUT_KEY },
        ].map((lookup) => ({ ...lookup, user_id, kind: "vocab" })),
      )
    ).error,
  ).toBeNull();

  await page.goto("/history?kind=vocab");
  await expect(row(page, "梅雨")).toContainText("✓ 已收藏");
  await shotPair(page, "r11-history-vocab");
  await row(page, "梅雨").getByRole("link").click();
  await expect(page).toHaveURL(`/cards/${single}?from=%2Fhistory%3Fkind%3Dvocab`);
  await page.getByRole("link", { name: "← 查詢紀錄" }).click();
  await expect(page).toHaveURL("/history?kind=vocab");
  await row(page, "生").getByRole("link").click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/cards" &&
      url.searchParams.get("q") === "生" &&
      url.searchParams.get("type") === "vocab",
  );
  await expect(page.getByRole("heading", { name: "生", exact: true })).toHaveCount(2);
  await page.goto("/history?kind=vocab");
  await row(page, "直前").getByRole("link").click();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/" && url.searchParams.get("q") === "直前",
  );

  await page.goto("/history?kind=input");
  await expect(row(page, sentence)).toContainText("✓ 已收藏");
  await expect(row(page, long)).toContainText("✓ 已收藏");
  await expect(row(page, unsavedSentence)).not.toContainText("✓ 已收藏");
  await shotPair(page, "r11-history-input");
  for (const [text, id] of [
    [sentence, sentenceId],
    [long, longId],
  ]) {
    await row(page, text).getByRole("link").click();
    await expect(page).toHaveURL(`/cards/${id}?from=%2Fhistory%3Fkind%3Dinput`);
    await page.getByRole("link", { name: "← 查詢紀錄" }).click();
    await expect(page).toHaveURL("/history?kind=input");
  }
  await row(page, unsavedSentence).getByRole("link").click();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/" && url.searchParams.get("q") === unsavedSentence,
  );
  await page.goto("/review");
  await expect(
    page.getByRole("link", { name: /查過的卡.*0 到期 \/ 3 張/ }),
  ).toBeVisible();
});

test("suggested cards link to the saved card immediately and after reanalysis", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page, `r11-analyze-${randomUUID()}@example.com`);
  const input = "私は昨日、映画を見ましたでした。";
  async function analyze() {
    await page.goto("/");
    await page.getByLabel("日文", { exact: true }).fill(input);
    await page.getByRole("button", { name: "送出", exact: true }).click();
    await page.getByRole("button", { name: "整句交給 AI" }).click();
    await expect(page.getByText(`解析完成：${input}`)).toBeVisible();
  }
  const suggestion = () =>
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "朗讀：〜わけにはいかない" }) });
  await analyze();
  await suggestion().getByRole("button", { name: "收藏：〜わけにはいかない" }).click();
  await expect(suggestion()).toContainText("✓ 已加入");
  const link = suggestion().getByRole("link", { name: "查看卡片" });
  await expect(link).toHaveAttribute("href", /\/cards\/[a-f\d-]+\?from=%2F$/);
  const href = await link.getAttribute("href");
  await shotPair(page, "r11-added");
  await link.click();
  await expect(page).toHaveURL(href!);
  await expect(page.getByRole("link", { name: "← 首頁" })).toBeVisible();
  await analyze();
  await expect(suggestion()).toContainText("已經有這張卡");
  await expect(
    suggestion().getByRole("link", { name: "查看", exact: true }),
  ).toHaveAttribute("href", href!);
  await shotPair(page, "r11-existing");
  await suggestion().getByRole("link", { name: "查看", exact: true }).click();
  await expect(page).toHaveURL(href!);
});
