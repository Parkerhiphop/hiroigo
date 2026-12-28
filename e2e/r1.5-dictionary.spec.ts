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
    await expect(
      page.getByRole("main").getByRole("textbox", { name: "其他標籤" }),
    ).toBeVisible();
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

test("P2 caches card lookup, merges dictionary forms, refreshes versions and clears on sign-out", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `p2-lookup-${Date.now()}@example.com`;
  const admin = adminClient();
  await signIn(page, email);
  const userId = await userIdByEmail(email);
  const { data: deck } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .single();
  const { data: card, error } = await admin
    .from("card")
    .insert({
      user_id: userId,
      deck_id: deck!.id,
      type: "vocab",
      dedupe_key: "p2-test",
      lemma: "霞鯨縫",
      reading: "かすみくじらぬい",
      meaning_zh: "測試",
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  const { data: entries } = await admin
    .from("dict_entry")
    .upsert(
      [
        ...fixture.slice(0, 2),
        {
          jmdict_seq: 999_000_100,
          kanji: ["走る"],
          kana: ["はしる"],
          common: true,
          senses: [{ pos: ["v5r"], gloss: ["run"] }],
        },
      ],
      { onConflict: "jmdict_seq", ignoreDuplicates: true },
    )
    .select("id");
  const calls: string[] = [];
  let pauseNextAction = false;
  const blocked = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route("**/*", async (route) => {
    const action = route.request().headers()["next-action"];
    if (action) {
      calls.push(action);
      if (pauseNextAction) {
        pauseNextAction = false;
        blocked.resolve();
        await release.promise;
      }
    }
    await route.continue();
  });
  const stored = () =>
    page.evaluate(async (id) => {
      if (!(await indexedDB.databases()).some((db) => db.name === "hiroigo-card-lookup"))
        return null;
      return new Promise<{ cards: { id: string; lemma: string }[] } | null>((resolve) => {
        const request = indexedDB.open("hiroigo-card-lookup");
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("indexes").objectStore("indexes").get(id);
          get.onsuccess = () => {
            db.close();
            resolve(get.result ?? null);
          };
        };
      });
    }, userId);
  const input = page.getByRole("textbox", { name: "日文" });
  const paste = async (text: string) => {
    await input.fill("");
    await input.evaluate((element, value) => {
      element.dispatchEvent(new Event("paste", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        element,
        value,
      );
      element.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertFromPaste",
          data: value,
        }),
      );
    }, text);
  };
  try {
    await page.goto("/");
    await expect
      .poll(async () => (await stored())?.cards.some((row) => row.id === card!.id))
      .toBe(true);
    // A cold index must still support the existing server lookup.
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const request = indexedDB.open("hiroigo-card-lookup");
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("indexes", "readwrite");
          tx.objectStore("indexes").clear();
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      });
    });
    pauseNextAction = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await blocked.promise;
    await paste("霞鯨縫");
    release.resolve();
    await expect(page.getByRole("option", { name: /霞鯨縫/ })).toBeVisible();
    await expect
      .poll(async () => (await stored())?.cards.some((row) => row.id === card!.id))
      .toBe(true);
    await page.waitForLoadState("networkidle");

    calls.length = 0;
    await paste("霞鯨縫");
    await expect(page.getByRole("option", { name: /霞鯨縫/ })).toBeVisible();
    expect(calls).toHaveLength(0);
    await shotPair(page, "p2-own-card");
    await paste("忖度");
    await expect(
      page.getByRole("button", { name: "加入卡片：忖度" }).first(),
    ).toBeVisible();
    expect(calls).toHaveLength(1);
    calls.length = 0;
    await paste("走った");
    await expect(page.getByText(/已轉成辭書形/)).toBeVisible();
    expect(calls).toHaveLength(1);
    await paste("忖度");
    await page.getByRole("button", { name: "加入卡片：忖度" }).first().click();
    await expect(page.getByText("✓ 已加入")).toBeVisible();
    calls.length = 0;
    await paste("忖度");
    await expect(page.getByRole("option", { name: /忖度/ })).toBeVisible();
    expect(calls).toHaveLength(0);
    await paste("霞鯨縫");
    await page.getByRole("option", { name: /霞鯨縫/ }).click();
    await expect(page).toHaveURL(/\/cards\//);
    await page.getByRole("link", { name: "← 首頁", exact: true }).click();
    await paste("霞鯨縫");
    await expect(page.getByRole("option", { name: /霞鯨縫.*查 1/ })).toBeVisible();
    // Wait until the updated snapshot has been stored, then the next open should only check the version.
    await expect
      .poll(async () => (await stored())?.cards.some((row) => row.lemma === "忖度"))
      .toBe(true);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    calls.length = 0;
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(calls).toHaveLength(1);
    await admin.from("card").update({ lemma: "霞鯨縫改" }).eq("id", card!.id);
    await page.reload();
    await expect
      .poll(async () => (await stored())?.cards.some((row) => row.lemma === "霞鯨縫改"))
      .toBe(true);
    await admin.from("card").delete().eq("id", card!.id);
    await page.reload();
    await expect
      .poll(async () => (await stored())?.cards.some((row) => row.id === card!.id))
      .toBe(false);
    await page.goto("/settings");
    await page.getByRole("button", { name: "登出" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(await stored()).toBeNull();
    await signIn(page, `p2-other-${Date.now()}@example.com`);
    await page.goto("/");
    await paste("忖度");
    await expect(
      page.getByRole("button", { name: "加入卡片：忖度" }).first(),
    ).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
  } finally {
    release.resolve();
    if (entries?.length)
      await admin
        .from("dict_entry")
        .delete()
        .in(
          "id",
          entries.map((entry) => entry.id),
        );
  }
});
