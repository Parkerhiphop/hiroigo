import { expect, test, type Page } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";
import { waitForTriageReady } from "./helpers/triage-ready";

async function seed(page: Page, count: number) {
  const email = `r20-${crypto.randomUUID()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const deck = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  if (deck.error) throw deck.error;
  const cards = Array.from({ length: count }, (_, i) => ({
    id: `20000000-0000-4000-8000-${crypto.randomUUID().slice(24, 32)}${String(i).padStart(4, "0")}`,
    user_id: userId,
    deck_id: deck.data.id,
    type: "vocab",
    lemma: `分類語${i}`,
    reading: "ぶんるい",
    meaning_zh: `意思${i}`,
    jlpt_level: i < count - 1 ? 1 : 2,
    dedupe_key: `r20-${i}`,
    created_at: i === 0 ? "2026-12-28T00:00:00.123457Z" : "2026-12-28T00:00:00.123456Z",
  }));
  const { error } = await admin.from("card").insert(cards);
  if (error) throw error;
  cards.sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id),
  );

  return {
    cards,
    async logs() {
      const { data, error } = await admin
        .from("review_log")
        .select("card_id, rating, source")
        .eq("user_id", userId)
        .order("reviewed_at")
        .order("id");
      if (error) throw error;
      return data;
    },
    async markReviewed(cardId: string) {
      const { error } = await admin.from("review_state").insert({
        user_id: userId,
        card_id: cardId,
        template: "recognition",
        state: 2,
        due: new Date(Date.now() + 86_400_000).toISOString(),
        stability: 5,
        difficulty: 5,
        elapsed_days: 1,
        scheduled_days: 1,
        reps: 1,
        lapses: 0,
        learning_steps: 0,
        last_review: new Date().toISOString(),
        fsrs_version: "ts-fsrs@5.4.2/FSRS-6",
      });
      if (error) throw error;
    },
  };
}

const rows = (page: Page) => page.locator("[data-triage-card]");
const answers = (page: Page) => page.locator("[data-triage-answers]");
const rate = (page: Page, name: string, label = "會") =>
  page.getByRole("button", { name: `${label}：${name}`, exact: true });

async function delayWrites(page: Page, delay: number, sent: string[] = []) {
  await page.route("**/api/cards/triage**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      sent.push(request.postData() ?? "");
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    await route.continue();
  });
}

test("switches in place, preserves filters and history, and excludes reviewed cards", async ({
  page,
}) => {
  const { cards, markReviewed } = await seed(page, 5);
  const reviewed = cards[0];
  await markReviewed(reviewed.id);
  await page.goto("/cards?q=分類語&level=1&source=manual");
  let release: () => void = () => {};
  const firstBatch = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = /\/api\/cards\/triage\?/;
  await page.route(read, async (route) => {
    await firstBatch;
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "快速分類", exact: true }).click();
    await expect(page).toHaveURL(/q=.*source=manual&level=1&mode=triage$/);
    await expect(rows(page)).toHaveCount(3);
    await expect(rate(page, reviewed.lemma)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /加標籤/ })).toHaveCount(0);
  } finally {
    release();
  }
  await waitForTriageReady(page);
  await page.unroute(read);
  await shotPair(page, "r20-inline");
  await page.reload();
  await waitForTriageReady(page);
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("N 級", { exact: true }).selectOption("2");
  await expect(page).toHaveURL(/level=2.*mode=triage/);
  await expect(rate(page, "分類語4")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "完成", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "選取", exact: true })).toBeVisible();
  await page.goBack();
  await expect(rate(page, "分類語4")).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("button", { name: "選取", exact: true })).toBeVisible();
});

test("advances at the same mobile height and sends ten immediate ratings in order", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 900 });
  const { cards, logs } = await seed(page, 25);
  const sent: string[] = [];
  await delayWrites(page, 2000, sent);
  await page.goto("/cards?mode=triage");
  await waitForTriageReady(page);
  await expect(rows(page)).toHaveCount(25);
  await answers(page).first().scrollIntoViewIfNeeded();
  for (const [index, card] of cards.slice(0, 10).entries()) {
    const button = rate(page, card.lemma);
    const before = (await answers(page).nth(index).boundingBox())!.y;
    await expect(button).toBeEnabled();
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(
      Math.abs(
        (await answers(page)
          .nth(index + 1)
          .boundingBox())!.y - before,
      ),
    ).toBeLessThanOrEqual(2);
  }
  expect(sent.length).toBeLessThan(10);
  await expect(page.getByText(/送出中/)).toBeVisible();
  await expect
    .poll(async () => (await logs()).map(({ card_id }) => card_id), { timeout: 45_000 })
    .toEqual(cards.slice(0, 10).map(({ id }) => id));
  expect(sent).toHaveLength(10);
});

test("loads 100 matching cards with tied timestamps while ratings remain in the list", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { cards, logs } = await seed(page, 100);
  await page.goto("/cards?q=分類語&mode=triage");
  await waitForTriageReady(
    page,
    page.getByText("還有 100 張 · 不會 0 · 模糊 0 · 會 0", { exact: true }),
  );
  await expect(rows(page).nth(29)).toBeAttached();
  for (const index of [0, 25, 55, 85]) {
    await rows(page).nth(index).scrollIntoViewIfNeeded();
    await rate(page, cards[index].lemma).click();
  }
  await expect(rows(page)).toHaveCount(100);
  expect(
    await rows(page).evaluateAll((items) =>
      items.map((item) => item.getAttribute("data-triage-card")),
    ),
  ).toEqual(cards.map(({ id }) => id));
  await expect(page.getByRole("navigation", { name: "卡片分頁" })).toHaveCount(0);
  await expect(page.getByText("還有 96 張沒分")).toBeVisible();
  await page.getByRole("button", { name: "從頭看沒分的" }).click();
  await expect(rows(page).nth(1)).toBeInViewport();
  await expect.poll(async () => (await logs()).length).toBe(4);
});

test("changes and cancels a rating, then recovers three offline ratings automatically", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const { cards, logs } = await seed(page, 7);
  await page.goto("/cards?mode=triage");
  await waitForTriageReady(page);
  const card = cards[0];
  await rate(page, card.lemma).click();
  await rate(page, card.lemma, "不會").click();
  await expect.poll(logs).toEqual([{ card_id: card.id, rating: 1, source: "triage" }]);
  await rate(page, card.lemma, "不會").click();
  await expect.poll(logs).toEqual([]);
  await expect(page.getByText(/還有 7 張 · 不會 0 · 模糊 0 · 會 0/)).toBeVisible();
  await context.setOffline(true);
  try {
    for (const item of cards.slice(0, 3)) await rate(page, item.lemma).click();
    await expect(page.getByText("3 筆分類沒有送出")).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.setOffline(false);
  }
  await expect
    .poll(async () => (await logs()).map(({ card_id }) => card_id))
    .toEqual(cards.slice(0, 3).map(({ id }) => id));
  await expect(page.getByText(/筆分類沒有送出/)).toHaveCount(0);
});

test("drops a conflict, saves past completion and navigation, and supports keyboard entry", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { cards, logs, markReviewed } = await seed(page, 8);
  await page.goto("/review/triage?level=1");
  await expect(page).toHaveURL(/\/cards\?level=1&mode=triage$/);
  await waitForTriageReady(page);
  await expect(rows(page)).toHaveCount(7);
  await markReviewed(cards[0].id);
  await rate(page, cards[0].lemma).click();
  await expect(rows(page).first().getByRole("alert")).toContainText("這張卡已經複習過了");
  await expect(rate(page, cards[0].lemma)).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ArrowDown");
  const eligible = cards.filter(({ jlpt_level }) => jlpt_level === 1);
  await page.keyboard.press("2");
  await expect(rate(page, eligible[2].lemma, "模糊")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("1");
  await expect(rate(page, eligible[1].lemma, "不會")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await delayWrites(page, 2000);
  await page.keyboard.press("3");
  await page.getByRole("button", { name: "完成", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "選取", exact: true })).toBeVisible();
  await expect.poll(async () => (await logs()).length).toBe(3);
  await expect(page.getByText(/下次 /).first()).toBeVisible();
  await page.getByRole("button", { name: "快速分類", exact: true }).click();
  await rate(page, eligible[4].lemma).click();
  await page.getByRole("link", { name: "複習", exact: true }).first().click();
  await expect.poll(async () => (await logs()).length).toBe(4);
  await expect(page).toHaveURL(/\/review$/);
  const start = page.getByRole("link", { name: "開始分類" });
  await expect(start).toHaveAttribute("href", "/cards?mode=triage");
  await start.click();
  await expect(page).toHaveURL(/\/cards\?mode=triage$/);
});

test("retains queued ratings when reopening quick sort and still allows changes", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const {
    cards: [first, second],
    logs,
  } = await seed(page, 4);
  await delayWrites(page, 2000);
  await page.goto("/cards");
  const enter = page.getByRole("button", { name: "快速分類", exact: true });
  const finish = page.getByRole("button", { name: "完成", exact: true }).first();
  await enter.click();
  await rate(page, first.lemma).click();
  await rate(page, second.lemma).click();
  await finish.click();
  await enter.click();

  await expect(rate(page, first.lemma)).toHaveAttribute("aria-pressed", "true");
  await expect(rate(page, second.lemma)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("還有 2 張 · 不會 0 · 模糊 0 · 會 2")).toBeVisible();

  await rate(page, first.lemma, "不會").click();
  await expect(rate(page, first.lemma, "不會")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("還有 2 張 · 不會 1 · 模糊 0 · 會 1")).toBeVisible();
  await expect.poll(logs, { timeout: 20_000 }).toEqual([
    { card_id: second.id, rating: 4, source: "triage" },
    { card_id: first.id, rating: 1, source: "triage" },
  ]);

  await finish.click();
  await expect(page.getByText(/下次 /)).toHaveCount(2);
  await enter.click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rate(page, first.lemma, "不會")).toHaveCount(0);
  await expect(rate(page, second.lemma)).toHaveCount(0);
});

test("hides quick sort and selection when the card search is empty", async ({ page }) => {
  await seed(page, 2);
  await page.goto("/cards?q=無匹配雪鯨");
  await expect(page.getByText("符合 0 張")).toBeVisible();
  await expect(page.getByRole("button", { name: "快速分類", exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "選取", exact: true })).toHaveCount(0);
});
