import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

async function aiInputs(page: import("@playwright/test").Page): Promise<string[]> {
  const body = (await (await page.request.get("/api/e2e/ai-calls")).json()) as {
    inputs?: string[];
  };
  return body.inputs ?? [];
}

const testWithDictionary = test.extend<{ admin: ReturnType<typeof adminClient> }>({
  admin: async ({}, provideAdmin) => {
    const admin = adminClient();
    const { data, error } = await admin
      .from("dict_entry")
      .upsert(
        {
          jmdict_seq: 999_035_000,
          kanji: ["場合"],
          kana: ["ばあい"],
          common: true,
          senses: [{ pos: ["n"], gloss: ["case"] }],
        },
        { onConflict: "jmdict_seq", ignoreDuplicates: true },
      )
      .select("id");
    expect(error).toBeNull();
    try {
      await provideAdmin(admin);
    } finally {
      if (data?.length) {
        const cleanup = await admin
          .from("dict_entry")
          .delete()
          .in(
            "id",
            data.map(({ id }) => id),
          );
        expect(cleanup.error).toBeNull();
      }
    }
  },
});

testWithDictionary("matches cards locally before calling AI", async ({ page, admin }) => {
  test.setTimeout(180_000);
  const email = `local-${Date.now()}@example.com`;
  await signIn(page, email);
  await page.request.get("/api/e2e/ai-calls?reset=1");

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("諦める");
  await page.getByLabel("讀音").fill("あきらめる");
  await page.getByLabel("中文意思").fill("放棄");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("試験");
  await page.getByLabel("讀音").fill("しけん");
  await page.getByLabel("中文意思").fill("考試");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/cards/new");
  await page.getByText("文法", { exact: true }).click();
  await page.getByLabel("句型").fill("〜わけにはいかない");
  await page.getByLabel("中文意思").fill("不能…");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/");
  await page.getByLabel("日文").fill("試験を諦めるわけにはいかない。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByText("本機斷詞完成 · 對到 3 張卡片、0 處還沒對到"),
  ).toBeVisible();
  for (const headline of ["試験", "諦める", "〜わけにはいかない"]) {
    const row = page.getByRole("listitem").filter({ hasText: headline });
    await expect(row.getByText("卡片")).toBeVisible();
    await expect(row.getByText(/^查 /)).toBeVisible();
  }
  const beforeFull = await aiInputs(page);
  expect(beforeFull.some((input) => input.includes("試験を諦める"))).toBe(false);
  await shotPair(page, "local-matches");

  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText("解析完成：試験を諦めるわけにはいかない。")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "諦める" }).getByText("卡片"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "收藏：〜わけにはいかない" }),
  ).toHaveCount(0);
  expect(
    (await aiInputs(page)).some(
      (input) =>
        input.startsWith("Analyze this input:") &&
        input.includes("試験を諦めるわけにはいかない。"),
    ),
  ).toBe(true);

  await page
    .getByLabel("日文")
    .fill("試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByText("本機斷詞完成 · 對到 3 張卡片、字典查到 1 個、1 處還沒對到"),
  ).toBeVisible();
  const dictionaryHits = page.getByRole("region", { name: "還沒對到 · 字典查到" });
  await expect(dictionaryHits.getByText("場合", { exact: true })).toBeVisible();
  const dictionaryMisses = page.getByRole("region", { name: "還沒對到 · 字典也查不到" });
  await expect(
    dictionaryMisses.getByText("ぐだぐだしてる", { exact: true }),
  ).toBeVisible();
  const analyzeMisses = page.getByRole("button", { name: "用 AI 解析沒對到的 1 處" });
  await expect(analyzeMisses).toBeEnabled();
  expect((await aiInputs(page)).some((input) => input.includes("ぐだぐだしてる"))).toBe(
    false,
  );

  await analyzeMisses.click();
  await expect(page.getByText("只補上還沒對到的 1 處。")).toBeVisible();
  await expect(page.getByText(/拖拖拉拉、不乾脆/)).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "試験" }).getByText("卡片"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "收藏：試験" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "收藏：場合" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "收藏：ぐだぐだしてる" })).toBeEnabled();
  expect(
    (await aiInputs(page))
      .filter((input) => input.includes("ぐだぐだしてる"))
      .map((input) => input.split("\n\nSentence:")[0]),
  ).toEqual(["Analyze only these unmatched spans:\n- ぐだぐだしてる"]);
  await shotPair(page, "ai-fallback");

  const aiRow = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "收藏：ぐだぐだしてる" }) });
  await expect(aiRow.getByText("AI", { exact: true })).toBeVisible();
  await aiRow.getByRole("button", { name: "收藏：ぐだぐだしてる" }).click();
  await expect(page.getByText("✓ 已收藏")).toBeVisible();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "✓ 已收藏" })
      .getByText("AI", { exact: true }),
  ).toHaveCount(0);
  await dictionaryHits.getByRole("button", { name: "加入卡片：場合" }).click();
  await expect(dictionaryHits.getByText("✓ 已加入")).toBeVisible();

  await page
    .getByLabel("日文")
    .fill("試験を諦めるわけにはいかない。ぐだぐだしてる場合じゃない。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByText("本機斷詞完成 · 對到 5 張卡片、0 處還沒對到"),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "ぐだぐだしてる" }).getByText("卡片"),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "場合" }).getByText("卡片"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /用 AI 解析沒對到的/ })).toHaveCount(0);

  const userId = await userIdByEmail(email);
  const { data: state } = await admin
    .from("review_state")
    .select("due, stability, difficulty")
    .eq("user_id", userId);
  expect(state ?? []).toEqual([]);
});

test("a tokenizer failure can fall back to the whole sentence", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, `local-fail-${Date.now()}@example.com`);
  await page.goto("/?tokenizer=fail");
  await page.getByLabel("日文").fill("試験を諦めるわけにはいかない。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByText("斷詞沒有準備好。可以重試，或改把整句交給 AI。"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "重試" })).toBeVisible();
  await expect(page.getByRole("button", { name: "整句交給 AI" })).toBeVisible();
});

test("matches a saved word beyond Supabase's first page", async ({ page }) => {
  test.setTimeout(90_000);
  const email = `local-paged-${Date.now()}@example.com`;
  await signIn(page, email);

  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: deck, error: deckError } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  if (deckError || !deck) throw new Error("could not load the default deck");

  const idPrefix = randomUUID().slice(0, 24);
  const cards = Array.from({ length: 1001 }, (_, index) => ({
    id: idPrefix + index.toString(16).padStart(12, "0"),
    user_id: userId,
    deck_id: deck.id,
    type: "vocab",
    dedupe_key: `test-pagination-${index}`,
    lemma: index === 1000 ? "試験" : `予備${index}`,
    reading: index === 1000 ? "しけん" : "よび",
    meaning_zh: index === 1000 ? "考試" : null,
  }));
  const { error } = await admin.from("card").insert(cards);
  if (error) throw new Error("could not seed the card library");

  await page.goto("/");
  await page.getByLabel("日文").fill("試験を。");
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "試験" }).getByText("卡片"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /用 AI 解析沒對到的/ })).toHaveCount(0);
  await page.getByRole("link", { name: /試験/ }).click();
  await expect(page).toHaveURL(/\/cards\/[a-f\d-]+\?from=%2F$/);
  await expect(page.getByRole("heading", { name: "試験" })).toBeVisible();
});
