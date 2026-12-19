import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const single = "霞鯨単";
const multi = "霞鯨複";
const absent = "霞鯨縫";
const add = (page: Page, word: string) =>
  page.getByRole("button", { name: `收藏：${word}` });
const row = (page: Page, word: string) =>
  page.getByRole("listitem").filter({ hasText: word });

test.describe("save looked-up words", () => {
  test.describe.configure({ mode: "default" });
  let entries: string[] = [];
  test.beforeAll(async () => {
    const { data, error } = await adminClient()
      .from("dict_entry")
      .insert(
        [
          [single, "かすみ", "mist"],
          [multi, "かすみ", "mist"],
          [multi, "くじら", "whale"],
        ].map(([writing, reading, gloss], index) => ({
          jmdict_seq: 999_100_100 + index,
          kanji: [writing],
          kana: [reading],
          common: true,
          senses: [{ pos: ["n"], gloss: [gloss] }],
        })),
      )
      .select("id");
    expect(error).toBeNull();
    entries = data!.map(({ id }) => id);
  });
  test.afterAll(async () => {
    if (entries.length) await adminClient().from("dict_entry").delete().in("id", entries);
  });

  async function seed(page: Page) {
    const email = `r10-${randomUUID()}@example.com`;
    await signIn(page, email);
    const user_id = await userIdByEmail(email);
    const admin = adminClient();
    const { data: deck } = await admin
      .from("deck")
      .select("id")
      .eq("user_id", user_id)
      .eq("is_default", true)
      .single();
    const createCard = async (lemma: string, reading: string) => {
      const { data, error } = await admin
        .from("card")
        .insert({
          user_id,
          deck_id: deck!.id,
          type: "vocab",
          lemma,
          reading,
          dedupe_key: dedupeKeyForCard({ type: "vocab", lemma, reading }),
          meaning_zh: "意思",
        })
        .select("id")
        .single();
      expect(error).toBeNull();
      return data!.id;
    };
    const saved = await createCard("諦める", "あきらめる");
    await createCard("無関係", "むかんけい");
    expect(
      (
        await admin.from("word_lookup").insert(
          [
            { lemma_key: single, reading_key: "かすみ", kind: "vocab" },
            { lemma_key: multi, reading_key: "", kind: "vocab" },
            { lemma_key: absent, reading_key: "かすみくじら", kind: "vocab" },
            { lemma_key: "諦める", reading_key: "あきらめる", kind: "vocab" },
            { lemma_key: "解析文", reading_key: ":input:", kind: "vocab" },
            { lemma_key: "〜から", reading_key: "", kind: "grammar" },
          ].map((lookup, i) => ({
            ...lookup,
            user_id,
            last_looked_up_at: new Date(Date.now() - i * 1000).toISOString(),
          })),
        )
      ).error,
    ).toBeNull();
    return { user_id, saved, createCard };
  }

  test("marks saved cards, saves single and selected entries, manual form, duplicate, focus", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { user_id, createCard } = await seed(page);
    await page.goto("/history");
    await expect(row(page, "諦める")).toContainText("✓ 已收藏");
    await page.getByRole("link", { name: "複習查過的卡 ›" }).click();
    await expect(page).toHaveURL("/review?looked=1");
    await expect(page.getByRole("heading", { name: "重點複習：查過的卡" })).toBeVisible();
    await shotPair(page, "r10-focus");
    await page.goto("/review");
    const focus = page.getByRole("region", { name: "重點複習" });
    await expect(focus.getByRole("listitem").first()).toContainText("查過的卡");
    await expect(focus.getByRole("link", { name: /查過的卡/ })).toContainText(
      "0 到期 / 1 張",
    );
    await focus.getByRole("link", { name: /查過的卡/ }).click();
    await page.getByRole("button", { name: /開始：全部練一輪/ }).click();
    await expect(page.getByText("諦める", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
    await page.getByRole("button", { name: /簡單/ }).click();
    await expect(
      page.getByRole("heading", { name: "重點複習：查過的卡 完成" }),
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          (await adminClient().from("review_state").select("id").eq("user_id", user_id))
            .data?.length,
      )
      .toBe(1);

    await page.goto("/history");
    await page.getByRole("link", { name: "未收藏", exact: true }).click();
    await expect(page).toHaveURL("/history?kind=unsaved");
    await expect(page.getByRole("listitem")).toHaveCount(3);
    await shotPair(page, "r10-unsaved");
    await page.setViewportSize({ width: 390, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await add(page, single).click();
    await expect(row(page, single)).toContainText("✓ 已收藏");
    await row(page, single).getByRole("link", { name: "查看", exact: true }).click();
    await expect(page.getByText(`「${single}」的意思`)).toBeVisible();
    await page.goto("/history?kind=unsaved");
    await expect(row(page, single)).toHaveCount(0);
    await add(page, multi).click();
    await expect(row(page, multi).getByRole("button", { name: "選這個" })).toHaveCount(2);
    await row(page, multi).getByRole("button", { name: "選這個" }).last().click();
    await expect(row(page, multi)).toContainText("✓ 已收藏");
    const selected = await adminClient()
      .from("card")
      .select("reading")
      .eq("user_id", user_id)
      .eq("lemma", multi)
      .single();
    expect(selected.data?.reading).toBe("くじら");
    await add(page, absent).click();
    await expect(row(page, absent).getByLabel("寫法")).toHaveValue(absent);
    await expect(row(page, absent).getByLabel("讀音")).toHaveValue("かすみくじら");
    await row(page, absent).getByRole("button", { name: "取消" }).click();
    await createCard(absent, "かすみくじら");
    await add(page, absent).click();
    await expect(row(page, absent)).toContainText("已經有這張卡");
    await expect
      .poll(
        async () =>
          (
            await adminClient()
              .from("word_lookup")
              .select("card_id")
              .eq("user_id", user_id)
              .eq("lemma_key", absent)
              .single()
          ).data?.card_id,
      )
      .toBeTruthy();
    const duplicates = await adminClient()
      .from("card")
      .select("id")
      .eq("user_id", user_id)
      .eq("lemma", absent);
    expect(duplicates.data).toHaveLength(1);
  });

  test("batch confirmation, cancel, and skips", async ({ page }) => {
    await seed(page);
    await page.goto("/history?kind=unsaved");
    await page.request.get("/api/e2e/ai-calls?reset=1");
    await page.getByRole("button", { name: "全部收藏（3）" }).click();
    await page.getByRole("button", { name: "取消", exact: true }).click();
    expect(await (await page.request.get("/api/e2e/ai-calls")).json()).toMatchObject({
      calls: 0,
    });
    await page.getByRole("button", { name: "全部收藏（3）" }).click();
    await page.getByRole("button", { name: "收藏", exact: true }).click();
    await expect(
      page.getByText("已收藏 1 個。2 個要自己選：有多個意思或字典查不到。"),
    ).toBeVisible();
    await expect(add(page, multi)).toBeEnabled();
    await expect(add(page, absent)).toBeEnabled();
    expect(await (await page.request.get("/api/e2e/ai-calls")).json()).toMatchObject({
      calls: 1,
    });
    await shotPair(page, "r10-batch-result");
  });

  test("stop waits for the in-flight word and leaves later words untouched", async ({
    page,
  }) => {
    const { user_id } = await seed(page);
    await page.goto("/history?kind=unsaved");
    await page.getByRole("button", { name: "全部收藏（3）" }).click();
    let calls = 0;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === "/history",
      async (route) => {
        if (route.request().method() === "POST") {
          calls++;
          if (calls === 1) await held;
        }
        await route.continue();
      },
    );
    try {
      await page.getByRole("button", { name: "收藏", exact: true }).click();
      await expect(page.getByText("儲存中…")).toBeVisible();
      await expect.poll(() => calls).toBe(1);
      await page.getByRole("button", { name: "停止" }).click();
    } finally {
      release();
    }
    await expect(row(page, single)).toContainText("✓ 已收藏");
    await expect(add(page, multi)).toBeEnabled();
    await expect(add(page, absent)).toBeEnabled();
    expect(calls).toBe(1);
    const { data } = await adminClient()
      .from("word_lookup")
      .select("lemma_key, card_id")
      .eq("user_id", user_id)
      .in("lemma_key", [multi, absent]);
    expect(data?.every((lookup) => lookup.card_id === null)).toBe(true);
  });

  test("manual creation links the lookup and persists the row until reload", async ({
    page,
  }) => {
    const { user_id, createCard } = await seed(page);
    await createCard(single, "かすみ");
    await createCard(multi, "かすみ");
    await page.goto("/history?kind=unsaved");
    await expect(page.getByRole("listitem")).toHaveCount(1);
    await add(page, absent).click();
    await row(page, absent).getByLabel("中文意思").fill("手動意思");
    await row(page, absent).getByRole("button", { name: "新增卡片" }).click();
    await expect(row(page, absent)).toContainText("✓ 已收藏");
    const { data } = await adminClient()
      .from("word_lookup")
      .select("card_id")
      .eq("user_id", user_id)
      .eq("lemma_key", absent)
      .single();
    expect(data?.card_id).toBeTruthy();
    await page.reload();
    await expect(page.getByText("查過的單字都收藏了")).toBeVisible();
    await expect(row(page, absent)).toHaveCount(0);
  });

  test("empty focus links to unsaved history", async ({ page }) => {
    const admin = adminClient();
    const foreign = await admin.auth.admin.createUser({
      email: `r10-other-${randomUUID()}@example.com`,
      email_confirm: true,
    });
    expect(foreign.error).toBeNull();
    const foreignId = foreign.data.user!.id;
    try {
      const deck = await admin
        .from("deck")
        .select("id")
        .eq("user_id", foreignId)
        .eq("is_default", true)
        .single();
      const card = await admin
        .from("card")
        .insert({
          user_id: foreignId,
          deck_id: deck.data!.id,
          type: "vocab",
          lemma: "秘密",
          reading: "ひみつ",
          dedupe_key: dedupeKeyForCard({
            type: "vocab",
            lemma: "秘密",
            reading: "ひみつ",
          }),
          meaning_zh: "秘密",
        })
        .select("id")
        .single();
      expect(card.error).toBeNull();
      const lookup = await admin.from("word_lookup").insert({
        user_id: foreignId,
        kind: "vocab",
        lemma_key: "秘密",
        reading_key: "ひみつ",
        card_id: card.data!.id,
      });
      expect(lookup.error).toBeNull();
      await signIn(page, `r10-empty-${randomUUID()}@example.com`);
      await page.goto("/review");
      await expect(
        page.getByRole("link", { name: /查過的卡.*0 到期 \/ 0 張/ }),
      ).toBeVisible();
      await page.goto("/review?looked=1");
      await expect(page.getByText("還沒有查過又收藏的卡")).toBeVisible();
      await page.getByRole("link", { name: "去查詢紀錄" }).click();
      await expect(page).toHaveURL("/history?kind=unsaved");
      await expect(page.getByText("查過的單字都收藏了")).toBeVisible();
      await page.goto("/history");
      await expect(page.getByText("秘密")).toHaveCount(0);
    } finally {
      await admin.auth.admin.deleteUser(foreignId);
    }
  });
});
