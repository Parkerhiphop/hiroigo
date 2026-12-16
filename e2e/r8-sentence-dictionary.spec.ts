import { expect, test, type Page } from "@playwright/test";

import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const fixture = [
  { kanji: ["便"], kana: ["べん"], gloss: "convenience" },
  { kanji: ["便"], kana: ["びん"], gloss: "flight; mail; transport service" },
  { kanji: ["明日"], kana: ["あした", "あす", "みょうにち"], gloss: "tomorrow" },
  {
    kanji: ["欠航"],
    kana: ["けっこう"],
    gloss:
      "flight cancellation; cancelled sailing; cancellation of a scheduled departure",
  },
].map(({ gloss, ...entry }, index) => ({
  ...entry,
  jmdict_seq: 999_008_000 + index,
  common: true,
  senses: [{ pos: ["n"], gloss: [gloss] }],
}));

const missesButton = /^用 AI 解析沒對到的/;

async function analyze(page: Page, sentence: string) {
  await page.getByLabel("日文").fill(sentence);
  await page.getByRole("button", { name: "送出", exact: true }).click();
}

async function seedCards(page: Page, words: readonly (readonly [string, string])[]) {
  const email = `r8-${Date.now()}-${test.info().workerIndex}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: deck, error } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  if (error || !deck) throw new Error("could not load the default deck");
  const cards = words.map(([lemma, reading]) => ({
    user_id: userId,
    deck_id: deck.id,
    type: "vocab" as const,
    lemma,
    reading,
    meaning_zh: "測試",
    dedupe_key: dedupeKeyForCard({ type: "vocab", lemma, reading }),
  }));
  expect((await admin.from("card").insert(cards)).error).toBeNull();
  await page.goto("/");
  return userId;
}

test.describe("sentence dictionary", () => {
  test.describe.configure({ mode: "default", timeout: 90_000 });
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
    expect(
      (await adminClient().from("dict_entry").delete().in("id", insertedIds)).error,
    ).toBeNull();
  });

  test("matches alternate readings of 明日 and adds the びん entry without counting べん", async ({
    page,
  }) => {
    const userId = await seedCards(page, [
      ["明日", "あす"],
      ["便", "べん"],
    ]);
    await analyze(page, "明日の便に振り替えてもらいました。");

    const matched = page.getByRole("region", { name: "已對到（來自你的字庫）" });
    await expect(matched.getByText("明日", { exact: true })).toBeVisible();
    await expect(matched.getByText("便", { exact: true })).toHaveCount(0);
    const dictionary = page.getByRole("region", { name: "還沒對到 · 字典查到" });
    await expect(dictionary.getByText("びん", { exact: true })).toBeVisible();
    const add = dictionary.getByRole("button", { name: "加入卡片：便" });
    await expect(add).toHaveCount(1);
    const lookup = await adminClient()
      .from("word_lookup")
      .select("reading_key")
      .eq("user_id", userId)
      .eq("lemma_key", "便");
    expect(lookup.error).toBeNull();
    expect(lookup.data).toEqual([]);

    await add.click();
    await expect(dictionary.getByText("✓ 已加入")).toBeVisible();
    await dictionary.getByRole("link", { name: "查看卡片" }).click();
    await expect(page.getByRole("heading", { name: "便", exact: true })).toBeVisible();
    await expect(page.getByText("びん", { exact: true }).first()).toBeVisible();
    await page.goto("/");
    await analyze(page, "明日の便。");
    const flight = matched.getByRole("link", { name: /便/ });
    await expect(flight).toContainText("びん");
    await expect(flight).not.toContainText("べん");
  });

  test("sends only dictionary misses to AI and keeps the dictionary row on one line", async ({
    page,
  }) => {
    await seedCards(page, [
      ["台風", "たいふう"],
      ["飛行機", "ひこうき"],
      ["なる", "なる"],
    ]);
    await analyze(page, "台風で飛行機が欠航になりました。ぬぺぽぴ。");
    const dictionary = page.getByRole("region", { name: "還沒對到 · 字典查到" });
    const misses = page.getByRole("region", { name: "還沒對到 · 字典也查不到" });
    await expect(dictionary.getByText("欠航", { exact: true })).toBeVisible();
    await expect(misses.getByText("ぬぺぽぴ", { exact: true })).toBeVisible();
    await expect(misses.getByRole("listitem")).toHaveCount(1);
    await expect(page.locator('input[name="misses"]')).toHaveValue('["ぬぺぽぴ"]');
    await expect(
      page.getByText("本機斷詞完成 · 對到 3 張卡片、字典查到 1 個、1 處還沒對到"),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const gloss = dictionary.getByText(/flight cancellation/);
    await expect(gloss).toBeVisible();
    expect(
      await gloss.evaluate((span) => {
        const line = span.parentElement!;
        const style = getComputedStyle(line);
        return style.whiteSpace === "nowrap" && style.textOverflow === "ellipsis";
      }),
    ).toBe(true);
    await shotPair(page, "sentence-dictionary-mixed");

    await page.getByRole("button", { name: "用 AI 解析沒對到的 1 處" }).click();
    await expect(page.getByText("只補上還沒對到的 1 處。")).toBeVisible();
    const response = await page.request.get("/api/e2e/ai-calls");
    const { inputs } = (await response.json()) as { inputs: string[] };
    expect(
      inputs.some(
        (input) =>
          input.split("\n\nSentence:")[0] ===
          "Analyze only these unmatched spans:\n- ぬぺぽぴ",
      ),
    ).toBe(true);
  });

  test("hides the misses action when JMdict finds every unmatched span", async ({
    page,
  }) => {
    await signIn(page, `r8-all-${Date.now()}@example.com`);
    await page.goto("/");
    await analyze(page, "明日の便。");
    await expect(
      page.getByText("本機斷詞完成 · 對到 0 張卡片、字典查到 2 個、0 處還沒對到"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: missesButton })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "整句交給 AI" })).toBeEnabled();
  });

  test("waits for the dictionary and falls back to all spans when the request fails", async ({
    page,
  }) => {
    await signIn(page, `r8-error-${Date.now()}@example.com`);
    await page.goto("/");
    const reply = Promise.withResolvers<void>();
    await page.route(
      (url) => url.pathname === "/",
      async (route) => {
        const request = route.request();
        if (request.method() !== "POST" || !request.headers()["next-action"]) {
          return route.fallback();
        }
        const payload = request.postDataJSON();
        if (!Array.isArray(payload?.[0])) return route.fallback();
        await reply.promise;
        await route.fulfill({ status: 503 });
      },
    );

    try {
      await analyze(page, "明日の便。");
      await expect(page.getByText("查字典中…")).toBeVisible();
      await expect(page.getByRole("button", { name: missesButton })).toBeDisabled();
    } finally {
      reply.resolve();
    }
    const misses = page.getByRole("region", { name: "還沒對到", exact: true });
    await expect(misses.getByText("字典沒有回應")).toBeVisible();
    await expect(misses.getByRole("listitem")).toHaveCount(2);
    await expect(page.locator('input[name="misses"]')).toHaveValue('["明日","便"]');
    await expect(
      page.getByRole("button", { name: "用 AI 解析沒對到的 2 處" }),
    ).toBeEnabled();
    await shotPair(page, "sentence-dictionary-error");
  });
});
