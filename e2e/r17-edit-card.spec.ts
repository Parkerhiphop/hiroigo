import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const reading = "でんせんびょう";
const oldLemma = "傳染病";
const newLemma = "伝染病";

async function setup(page: Page) {
  const email = `r17-${randomUUID()}@example.com`;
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

  async function card(lemma: string, meaning_zh = "感染性疾病") {
    const identity = { type: "vocab" as const, lemma, reading };
    const { data, error } = await admin
      .from("card")
      .insert({
        ...identity,
        user_id,
        meaning_zh,
        deck_id: deck.data!.id,
        dedupe_key: dedupeKeyForCard(identity),
        tags: ["新聞"],
        jlpt_level: 2,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    return data!.id as string;
  }

  async function reviewState(card_id: string, due: string) {
    const { error } = await admin.from("review_state").insert({
      user_id,
      card_id,
      template: "recognition",
      state: 2,
      due,
      stability: 5,
      difficulty: 5,
      elapsed_days: 1,
      scheduled_days: 1,
      reps: 3,
      lapses: 0,
      learning_steps: 0,
      fsrs_version: "ts-fsrs@5.4.2/FSRS-6",
    });
    expect(error).toBeNull();
  }

  return { admin, user_id, card, reviewState };
}

const edit = (page: Page) =>
  page
    .getByRole("main")
    .locator("header")
    .getByRole("button", { name: "編輯", exact: true });
const save = (page: Page) => page.getByRole("button", { name: "儲存", exact: true });

async function checkMobile(page: Page) {
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  for (const button of await page.getByRole("main").getByRole("button").all()) {
    const box = await button.boundingBox();
    if (box) expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

test("editing identity preserves metadata, review progress, lookup count and refreshes search", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { admin, user_id, card, reviewState } = await setup(page);
  const id = await card(oldLemma);
  await reviewState(id, new Date(Date.now() + 86_400_000).toISOString());
  expect(
    (
      await admin.from("word_lookup").insert({
        user_id,
        lemma_key: oldLemma,
        reading_key: reading,
        kind: "vocab",
        lookup_count: 4,
      })
    ).error,
  ).toBeNull();

  await page.goto("/");
  await page.getByRole("textbox", { name: "日文", exact: true }).fill(oldLemma);
  await expect(page.getByRole("option", { name: new RegExp(oldLemma) })).toBeVisible();
  await page.goto(`/cards/${id}?from=%2F`);
  await expect(page.getByText("查 4", { exact: true })).toBeVisible();
  await checkMobile(page);
  await shotPair(page, "r17-card");
  const review = page.getByRole("region", { name: "複習" });
  const due = review.locator("dd").nth(1);
  const priorDue = await due.innerText();
  await expect(review.getByText("已複習 3 次")).toBeVisible();

  await edit(page).click();
  await page.getByRole("textbox", { name: "寫法", exact: true }).fill(newLemma);
  await checkMobile(page);
  await shotPair(page, "r17-edit-card");
  await save(page).click();
  await expect(page.getByRole("heading", { name: newLemma, exact: true })).toBeVisible();
  await expect(due).toHaveText(priorDue);
  await expect(review.getByText("已複習 3 次")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "移除標籤：新聞", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("N 級", { exact: true })).toHaveValue("2");
  await expect(page.getByText("查 4", { exact: true })).toBeVisible();

  const lookup = await admin
    .from("word_lookup")
    .select("card_id, lookup_count")
    .eq("user_id", user_id)
    .eq("lemma_key", oldLemma)
    .single();
  expect(lookup.data).toEqual({ card_id: id, lookup_count: 4 });

  await page.getByRole("link", { name: "← 首頁" }).click();
  await page.getByRole("textbox", { name: "日文", exact: true }).fill(newLemma);
  await expect(page.getByRole("option", { name: new RegExp(newLemma) })).toBeVisible();
});

test("validates required fields, permits a blank imported meaning, and links duplicates", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { admin, card } = await setup(page);
  const id = await card(oldLemma);
  const otherId = await card(newLemma, "");
  await page.goto(`/cards/${id}`);
  await edit(page).click();
  await page.getByRole("textbox", { name: "讀音", exact: true }).fill("");
  await save(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "請填寫讀音" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "讀音", exact: true })).toHaveValue("");
  await page.getByRole("textbox", { name: "讀音", exact: true }).fill(reading);
  await page.getByRole("textbox", { name: "寫法", exact: true }).fill(newLemma);
  await save(page).click();
  const duplicate = page.getByRole("alert").filter({ hasText: "已經有這張卡" });
  await expect(
    duplicate.getByRole("link", { name: "查看", exact: true }),
  ).toHaveAttribute("href", `/cards/${otherId}`);
  await expect(page.getByRole("textbox", { name: "寫法", exact: true })).toHaveValue(
    newLemma,
  );
  const unchanged = await admin
    .from("card")
    .select("lemma, reading")
    .eq("id", id)
    .single();
  expect(unchanged.data).toEqual({ lemma: oldLemma, reading });

  await duplicate.getByRole("link", { name: "查看", exact: true }).click();
  await edit(page).click();
  await expect(page.getByRole("textbox", { name: "中文意思", exact: true })).toHaveValue(
    "",
  );
  await page.getByRole("textbox", { name: "備註", exact: true }).fill("匯入備註");
  await save(page).click();
  await expect(page.getByText("匯入備註", { exact: true })).toBeVisible();
});

test("adds examples to review, validates, edits and confirms deletion", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { admin, user_id, card, reviewState } = await setup(page);
  const id = await card(newLemma);
  await reviewState(id, new Date(Date.now() - 60_000).toISOString());
  const prior = "伝染病の予防には手洗いが大切だ。";
  expect(
    (
      await admin.from("card_context").insert({
        user_id,
        card_id: id,
        snippet: prior,
      })
    ).error,
  ).toBeNull();
  const snippet = "伝染病が流行している。";
  const updated = "伝染病を予防する。";
  await page.goto(`/cards/${id}`);
  const examples = page.getByRole("region", { name: "例句", exact: true });
  const add = examples.getByRole("button", { name: "＋ 新增例句" });
  const sentence = examples.getByRole("textbox", { name: "例句", exact: true });
  await add.click();
  await expect(edit(page)).toBeDisabled();
  await save(page).click();
  await expect(
    examples.getByRole("alert").filter({ hasText: "請填寫例句" }),
  ).toBeVisible();
  await sentence.fill(snippet);
  await examples
    .getByRole("textbox", { name: "例句中文（選填）", exact: true })
    .fill("傳染病正在流行。");
  await save(page).click();
  await expect(sentence).toHaveCount(0);
  await expect(examples.getByText(snippet, { exact: true })).toBeVisible();

  await page.goto("/review");
  await page.getByRole("button", { name: "開始複習（1 張）" }).click();
  await page.getByRole("button", { name: /顯示答案/ }).click();
  await expect(page.getByText(prior, { exact: true })).toBeVisible();
  await expect(page.getByText(snippet, { exact: true })).toBeVisible();

  await page.goto(`/cards/${id}`);
  await add.click();
  await sentence.fill("伝染病が 流行している！");
  await save(page).click();
  await expect(examples.getByRole("alert")).toHaveText("這句已經在這張卡裡了");
  await examples.getByRole("button", { name: "取消", exact: true }).click();

  const editExample = (text: string) =>
    examples
      .getByRole("listitem")
      .filter({ has: page.getByText(text, { exact: true }) })
      .getByRole("button", { name: "編輯", exact: true });
  await editExample(snippet).click();
  await expect(add).toBeDisabled();
  await expect(sentence).toHaveValue(snippet);
  await checkMobile(page);
  await shotPair(page, "r17-edit-example");
  await sentence.fill(updated);
  await save(page).click();
  await expect(sentence).toHaveCount(0);
  await expect(examples.getByText(updated, { exact: true })).toBeVisible();
  await editExample(updated).click();
  await examples.getByRole("button", { name: "刪除", exact: true }).click();
  await examples.getByRole("button", { name: "不刪", exact: true }).click();
  await expect(sentence).toHaveValue(updated);
  await examples.getByRole("button", { name: "刪除", exact: true }).click();
  await examples.getByRole("button", { name: "確定刪除", exact: true }).click();
  await expect(examples.getByText(updated, { exact: true })).toHaveCount(0);
  await editExample(prior).click();
  await examples.getByRole("button", { name: "刪除", exact: true }).click();
  await examples.getByRole("button", { name: "確定刪除", exact: true }).click();
  await expect(examples.getByText("還沒有例句", { exact: true })).toBeVisible();
});
