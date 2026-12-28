import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const old = "傳染病";
const modern = "伝染病";
const reading = "でんせんびょう";
const input = (page: Page) => page.getByRole("textbox", { name: "日文" });
const add = (page: Page, word: string) =>
  page.getByRole("button", { name: `加入卡片：${word}`, exact: true });
const hint = (page: Page) => page.getByText(/已換成日文漢字：伝染病/);

let fixtureIds: string[] = [];

test.describe.configure({ mode: "default" });

test.beforeAll(async () => {
  const admin = adminClient();
  for (const [index, kanji, kana, gloss] of [
    [0, [modern], reading, "infectious disease"],
    [1, ["学校", "學校"], "がっこう", "school"],
  ] as const) {
    const existing = await admin
      .from("dict_entry")
      .select("id")
      .contains("kanji", [kanji[0]])
      .limit(1);
    expect(existing.error).toBeNull();
    if (existing.data?.length) continue;
    const { data, error } = await admin
      .from("dict_entry")
      .insert({
        jmdict_seq: 999_118_000 + index,
        kanji: [...kanji],
        kana: [kana],
        common: true,
        senses: [{ pos: ["n"], gloss: [gloss] }],
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    fixtureIds.push(data!.id);
  }
});

test.afterAll(async () => {
  if (fixtureIds.length) {
    expect(
      (await adminClient().from("dict_entry").delete().in("id", fixtureIds)).error,
    ).toBeNull();
    fixtureIds = [];
  }
});

async function seed(page: Page) {
  const email = `r18-${randomUUID()}@example.com`;
  await signIn(page, email);
  const userId = await userIdByEmail(email);
  const admin = adminClient();
  await page.request.get("/api/e2e/ai-calls?reset=1");
  return { admin, userId };
}

async function createCard(userId: string, lemma: string) {
  const admin = adminClient();
  const { data: deck, error } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  expect(error).toBeNull();
  const { data, error: cardError } = await admin
    .from("card")
    .insert({
      user_id: userId,
      deck_id: deck!.id,
      type: "vocab",
      lemma,
      reading,
      meaning_zh: "測試",
      dedupe_key: dedupeKeyForCard({ type: "vocab", lemma, reading }),
    })
    .select("id")
    .single();
  expect(cardError).toBeNull();
  return data!.id;
}

async function expectNoAi(page: Page) {
  const result = await page.request.get("/api/e2e/ai-calls");
  expect(result.ok()).toBe(true);
  expect(await result.json()).toMatchObject({ calls: 0 });
}

test("looks up and saves Japanese headwords from Taiwanese spellings", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/");
  await input(page).fill(modern);
  await expect(add(page, modern)).toBeVisible();
  await expect(hint(page)).toHaveCount(0);

  await input(page).fill(old);
  await expect(add(page, modern)).toBeVisible();
  await expect(hint(page)).toBeVisible();
  await expect(page.getByText(reading, { exact: true }).first()).toBeVisible();
  await expect(input(page)).toHaveValue(old);
  await expect(page.getByText(/已轉成辭書形/)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expectNoAi(page);
  await shotPair(page, "r18-dictionary");
  await add(page, modern).click();
  await page.getByRole("link", { name: "查看卡片", exact: true }).click();
  await expect(page.getByRole("heading", { name: modern, exact: true })).toBeVisible();

  await page.request.get("/api/e2e/ai-calls?reset=1");
  await page.goto("/");
  await input(page).fill("學校");
  await expect(add(page, "学校").first()).toBeVisible();
  await expect(add(page, "學校")).toHaveCount(0);
  await expectNoAi(page);
  await add(page, "学校").first().click();
  await page.getByRole("link", { name: "查看卡片", exact: true }).click();
  await expect(page.getByRole("heading", { name: "学校", exact: true })).toBeVisible();
});

for (const writing of [modern, old]) {
  test(`finds a saved ${writing} card when querying ${old}`, async ({ page }) => {
    const { userId } = await seed(page);
    await createCard(userId, writing);
    await page.goto("/");
    await input(page).fill(old);
    await expect(page.getByRole("option", { name: new RegExp(writing) })).toBeVisible();
    await expect(hint(page)).toHaveCount(writing === modern ? 1 : 0);
    await expectNoAi(page);
  });
}

test("tokenizes converted Japanese while keeping the original sentence in the textarea", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/");
  await page.setViewportSize({ width: 390, height: 900 });
  const sentence = "傳染病が流行っている。";
  await input(page).fill(sentence);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  const dictionary = page.getByRole("region", { name: "還沒對到 · 字典查到" });
  await expect(
    dictionary.getByRole("button", { name: `加入卡片：${modern}` }),
  ).toBeVisible();
  await expect(input(page)).toHaveValue(sentence);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expectNoAi(page);
});

for (const alreadySaved of [false, true]) {
  test(`history links a Japanese card for the old spelling (already saved: ${alreadySaved})`, async ({
    page,
  }) => {
    const { admin, userId } = await seed(page);
    const cardId = alreadySaved ? await createCard(userId, modern) : null;
    const { data, error } = await admin
      .from("word_lookup")
      .insert({
        user_id: userId,
        kind: "vocab",
        lemma_key: old,
        reading_key: reading,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    await page.goto("/history?kind=unsaved");
    const row = page.getByRole("listitem").filter({ hasText: old });
    await row.getByRole("button", { name: `收藏：${old}` }).click();
    const saved = row.getByRole("status").filter({
      hasText: alreadySaved ? "已經有這張卡" : "✓ 已收藏",
    });
    const candidate = row.getByRole("button", { name: "選這個" }).first();
    await expect(saved.or(candidate)).toBeVisible();
    if (await candidate.isVisible()) await candidate.click();
    await expect(saved).toBeVisible();
    const { data: lookup, error: lookupError } = await admin
      .from("word_lookup")
      .select("card_id, lemma_key")
      .eq("id", data!.id)
      .single();
    expect(lookupError).toBeNull();
    expect(lookup?.lemma_key).toBe(old);
    if (cardId) expect(lookup?.card_id).toBe(cardId);
    const card = await admin
      .from("card")
      .select("lemma")
      .eq("id", lookup!.card_id!)
      .single();
    expect(card.data?.lemma).toBe(modern);
    if (alreadySaved) await expectNoAi(page);
  });
}
