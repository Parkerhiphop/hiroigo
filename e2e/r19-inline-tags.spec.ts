import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

test.describe.configure({ timeout: 120_000 });

async function seed(page: Page, cards: { lemma: string; tags?: string[] }[]) {
  const email = `r19-${randomUUID()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const user_id = await userIdByEmail(email);
  const { data: deck, error } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", user_id)
    .eq("is_default", true)
    .single();
  if (error) throw error;
  const result = await admin
    .from("card")
    .insert(
      cards.map(({ lemma, tags }) => ({
        user_id,
        deck_id: deck.id,
        lemma,
        reading: "よみ",
        meaning_zh: "意思",
        type: "vocab" as const,
        tags: tags ?? [],
        dedupe_key: `r19-${lemma}`,
      })),
    )
    .select("id, lemma");
  if (result.error) throw result.error;
  return { user_id, cards: result.data };
}

const main = (page: Page) => page.getByRole("main");
const row = (page: Page, word: string) =>
  main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: word, exact: true }) });
const box = (scope: Page | Locator) => scope.getByRole("textbox", { name: "其他標籤" });
const tag = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

async function shot(page: Page, name: string) {
  await page.setViewportSize({ width: 390, height: 900 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await shotPair(page, `r19-${name}`);
}

async function activate(page: Page, locator: Locator, keyboard: boolean, key = "Enter") {
  await expect(locator).toBeVisible();
  if (!keyboard) return locator.click();
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await locator.evaluate((el) => el === document.activeElement)) {
      await page.keyboard.press(key);
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error("Could not reach control with Tab");
}

async function analyze(page: Page, keyboard: boolean) {
  await page.goto("/");
  await main(page)
    .getByRole("textbox", { name: "日文", exact: true })
    .fill("認識を合わせる");
  await activate(page, main(page).getByRole("button", { name: /用 AI 解析/ }), keyboard);
  await expect(main(page).getByText("解析完成：認識を合わせる")).toBeVisible();
}

for (const keyboard of [false, true]) {
  test(`saves, tags, and reopens analysis rows (${keyboard ? "keyboard" : "pointer"})`, async ({
    page,
  }) => {
    await seed(page, [{ lemma: "御社", tags: ["就活"] }]);
    await analyze(page, keyboard);
    const word = main(page)
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "朗讀：にんしき", exact: true }) });
    await activate(page, tag(word, "收藏：認識"), keyboard);
    await expect(box(word)).toBeVisible();
    await expect(box(word)).not.toBeFocused();
    if (!keyboard) await shot(page, "just-saved");
    await activate(page, tag(word, "就活"), keyboard);
    await expect(tag(word, "移除標籤：就活")).toHaveAttribute("aria-pressed", "true");
    if (keyboard) await page.keyboard.press("Tab");
    await expect(box(word)).toBeVisible();
    if (keyboard) {
      for (
        let attempt = 0;
        attempt < 12 &&
        !(await box(word).evaluate((el) => el === document.activeElement));
        attempt++
      )
        await page.keyboard.press("Tab");
      await expect(box(word)).toBeFocused();
      await page.keyboard.insertText("會議");
      await page.keyboard.press("Enter");
    } else {
      await box(word).fill("會議");
      await box(word).press("Enter");
    }
    await expect(tag(word, "移除標籤：會議")).toBeVisible();
    const next = main(page)
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "朗讀：あわせる", exact: true }) });
    await activate(page, tag(next, "收藏：合わせる"), keyboard);
    const bar = next.getByRole("region", { name: "標籤" });
    await expect(bar.getByRole("button").first()).toHaveText("會議");
    await expect(box(word)).toHaveCount(0);
    await expect(word.getByText("會議", { exact: true })).toBeVisible();
    if (!keyboard) await shot(page, "collapsed");
    const link = word.getByRole("link", { name: "查看卡片" });
    const href = (await link.getAttribute("href"))!;
    const cardId = href.match(/\/cards\/([^?]+)/)![1];
    await expect
      .poll(
        async () =>
          (await adminClient().from("card").select("tags").eq("id", cardId).single()).data
            ?.tags,
      )
      .toEqual(["就活", "會議"]);
    await activate(page, link, keyboard);
    await expect(page).toHaveURL(href);
    await page.reload();
    await expect(tag(main(page), "移除標籤：就活")).toBeVisible();
    if (keyboard) return;
    await analyze(page, false);
    await expect(word.getByText("就活", { exact: true })).toBeVisible();
    await tag(word, "加標籤：認識").click();
    await tag(word, "移除標籤：就活").click();
    await expect(tag(word, "就活")).toHaveAttribute("aria-pressed", "false");
    await tag(main(page), "收藏：認識を合わせる").click();
    await expect(box(main(page))).toHaveCount(1);
    await expect(box(word)).toHaveCount(0);
  });
}

for (const keyboard of [false, true]) {
  test(`applies and undoes tags on selected cards (${keyboard ? "keyboard" : "pointer"})`, async ({
    page,
  }) => {
    await seed(page, [
      { lemma: "当事者意識", tags: ["就活"] },
      { lemma: "御社", tags: ["面試"] },
      { lemma: "棒人間" },
      { lemma: "耳栓", tags: ["旅行", "新聞", "料理"] },
    ]);
    await page.goto("/cards");
    if (!keyboard) {
      await tag(row(page, "耳栓"), "加標籤：耳栓").click();
      await shot(page, "list-open");
      await tag(row(page, "耳栓"), "面試").click();
      await expect(tag(row(page, "耳栓"), "移除標籤：面試")).toBeVisible();
      await expect(page).toHaveURL(/\/cards$/);
      await tag(row(page, "耳栓"), "收合").click();
      await expect(row(page, "耳栓").getByText("面試", { exact: true })).toBeVisible();
    }
    await activate(page, tag(main(page), "選取"), keyboard);
    for (const word of ["当事者意識", "御社", "棒人間"]) {
      const check = main(page).getByRole("checkbox", { name: `選取：${word}` });
      await activate(page, check, keyboard, "Space");
      await expect(check).toBeChecked();
    }
    const toolbar = main(page).getByRole("region", { name: "選取工具列" });
    await expect(
      toolbar.getByRole("region", { name: "標籤", exact: true }).getByRole("button"),
    ).toHaveCount(3);
    const mixed = tag(toolbar, "面試 1/3");
    await expect(mixed).toHaveAttribute("aria-pressed", "mixed");
    await activate(page, mixed, keyboard);
    await expect(main(page).getByText("已為 2 張卡加上「面試」")).toBeVisible();
    if (!keyboard) {
      await shot(page, "selection-applied");
      await tag(main(page), "復原").click();
      await expect(
        row(page, "当事者意識").getByText("面試", { exact: true }),
      ).toHaveCount(0);
      await expect(row(page, "棒人間").getByText("面試", { exact: true })).toHaveCount(0);
      await expect(row(page, "御社").getByText("面試", { exact: true })).toBeVisible();
      await mixed.click();
      await expect(main(page).getByText("已為 2 張卡加上「面試」")).toBeVisible();
    }
    await activate(page, tag(main(page), "就活 1/3"), keyboard);
    await expect(main(page).getByText("已為 2 張卡加上「就活」")).toBeVisible();
    await expect(main(page).getByRole("checkbox", { checked: true })).toHaveCount(3);
  });
}

test("keeps undo available after removing the filter tag from every selected card", async ({
  page,
}) => {
  await seed(page, [
    { lemma: "当事者意識", tags: ["面試"] },
    { lemma: "御社", tags: ["面試"] },
    { lemma: "棒人間" },
  ]);
  await page.goto(`/cards?${new URLSearchParams({ tag: "面試" })}`);
  await tag(main(page), "選取").click();
  await tag(main(page), "全選這一頁").click();
  await expect(main(page).getByRole("checkbox", { checked: true })).toHaveCount(2);

  const toolbar = main(page).getByRole("region", { name: "選取工具列" });
  await tag(toolbar, "移除標籤：面試").click();
  await expect(main(page).getByText("符合 0 張")).toBeVisible();
  await expect(main(page).getByRole("checkbox")).toHaveCount(0);
  await expect(tag(main(page), "快速分類")).toHaveCount(0);
  await expect(tag(main(page), "選取")).toHaveCount(0);

  const undo = tag(toolbar, "復原");
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(main(page).getByText("符合 2 張")).toBeVisible();
  await expect(row(page, "当事者意識")).toBeVisible();
  await expect(row(page, "御社")).toBeVisible();
  await expect(row(page, "棒人間")).toHaveCount(0);
});

test("confirms the exact matching search and keeps it in quick sort", async ({
  page,
}) => {
  const { user_id } = await seed(
    page,
    Array.from({ length: 32 }, (_, i) => ({ lemma: `語${i}`, tags: ["面試", "N2"] })),
  );
  await page.goto("/cards?q=語&source=manual&type=vocab&level=2&tag=面試");
  await tag(main(page), "選取").click();
  await tag(main(page), "選取全部 32 張符合的卡片").click();
  const chip = tag(main(page), "面試");
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(main(page).getByRole("link", { name: "逐張分類" })).toHaveAttribute(
    "href",
    /\/cards\?q=.*&type=vocab&source=manual&tag=.*&level=2&mode=triage$/,
  );
  await chip.click();
  await expect(main(page).getByText("要為 32 張卡加上「面試」嗎？")).toBeVisible();
  await tag(main(page), "取消").click();
  await expect(tag(main(page), "加上")).toHaveCount(0);
  const { count } = await adminClient()
    .from("card")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user_id)
    .contains("tags", ["面試"]);
  expect(count).toBe(32);
  await box(main(page)).fill("會議");
  await box(main(page)).press("Enter");
  await tag(main(page), "取消").click();
  const result = await adminClient()
    .from("card")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user_id)
    .contains("tags", ["會議"]);
  expect(result.count).toBe(0);
  await main(page).getByRole("link", { name: "逐張分類" }).click();
  await expect(page).toHaveURL(
    /q=.*&type=vocab&source=manual&tag=.*&level=2&mode=triage$/,
  );
  await expect(main(page).getByRole("region", { name: "選取工具列" })).toHaveCount(0);
});

test("rates only new cards and undoes the newly applied ratings", async ({ page }) => {
  const { user_id, cards } = await seed(
    page,
    ["当事者意識", "御社", "棒人間"].map((lemma) => ({ lemma })),
  );
  const admin = adminClient();
  const due = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const old = cards.find(({ lemma }) => lemma === "御社")!;
  const { error } = await admin.from("review_state").insert({
    user_id,
    card_id: old.id,
    template: "recognition",
    state: 2,
    due,
    stability: 5,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 5,
    reps: 3,
    lapses: 0,
    learning_steps: 0,
    last_review: new Date().toISOString(),
    fsrs_version: "ts-fsrs@5.4.2/FSRS-6",
  });
  expect(error).toBeNull();
  await page.goto("/cards");
  const prior = await row(page, "御社").getByText(/下次/).textContent();
  await tag(main(page), "選取").click();
  await tag(main(page), "全選這一頁").click();
  await tag(main(page), "會").click();
  await expect(
    main(page).getByText("2 張標成「會」，1 張複習過，沒有變動"),
  ).toBeVisible();
  for (const word of ["当事者意識", "棒人間"])
    await expect(row(page, word).getByText(/下次/)).toBeVisible();
  await expect(row(page, "御社").getByText(/下次/)).toHaveText(prior!);
  await shot(page, "difficulty-applied");
  await tag(main(page), "復原").click();
  for (const word of ["当事者意識", "棒人間"])
    await expect(row(page, word).getByText(/尚未複習/)).toBeVisible();
  await expect(row(page, "御社").getByText(/下次/)).toHaveText(prior!);
});

test("opens the same tag bar after dictionary and manual saves", async ({ page }) => {
  const { user_id } = await seed(page, [{ lemma: "御社", tags: ["就活"] }]);
  const admin = adminClient();
  const seq = 999_190_001;
  const dictionary = "接触鯨";
  const manual = "霞鯨縫";
  const { error } = await admin.from("dict_entry").upsert(
    {
      jmdict_seq: seq,
      kanji: [dictionary],
      kana: ["せっしょくくじら"],
      common: false,
      senses: [{ pos: ["n"], gloss: ["contact whale"] }],
    },
    { onConflict: "jmdict_seq" },
  );
  expect(error).toBeNull();
  try {
    await page.goto("/");
    const input = main(page).getByRole("textbox", { name: "日文", exact: true });
    await input.fill(dictionary);
    await tag(main(page), `加入卡片：${dictionary}`).click();
    await expect(box(main(page))).toBeVisible();
    await tag(main(page), "就活").click();
    await expect(tag(main(page), "移除標籤：就活")).toBeVisible();
    await input.fill(manual);
    await tag(main(page), "手動建卡").click();
    await main(page).getByRole("textbox", { name: "讀音" }).fill("かすみくじらぬい");
    await main(page).getByRole("textbox", { name: "中文意思" }).fill("霧鯨");
    await tag(main(page), "新增卡片").click();
    await expect(box(main(page))).toHaveCount(1);
    await tag(main(page), "就活").click();
    await expect
      .poll(
        async () =>
          (
            await admin
              .from("card")
              .select("tags")
              .eq("user_id", user_id)
              .eq("lemma", manual)
              .single()
          ).data?.tags,
      )
      .toEqual(["就活"]);
  } finally {
    await admin.from("dict_entry").delete().eq("jmdict_seq", seq);
  }
});
