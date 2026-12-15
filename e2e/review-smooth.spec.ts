import { expect, test, type Page, type Route } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

// P1 (docs/product/slices/p1.md): ratings are saved in the background, so the
// next card shows at once even when the server is slow or unreachable.

type SeedCard = { lemma: string; reading: string; meaning: string };

async function seedNewCards(email: string, cards: SeedCard[], newPerDay?: number) {
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const deck = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .eq("is_default", true)
    .single();
  if (deck.error || !deck.data) throw new Error("default deck is missing");
  if (newPerDay !== undefined) {
    const updated = await admin
      .from("deck")
      .update({ new_per_day: newPerDay })
      .eq("id", deck.data.id);
    if (updated.error) throw new Error("could not set new cards per day");
  }
  const start = Date.now() - cards.length * 60_000;
  const inserted = await admin
    .from("card")
    .insert(
      cards.map((card, index) => ({
        user_id: userId,
        deck_id: deck.data.id,
        type: "vocab",
        dedupe_key: `p1-${card.lemma}`,
        lemma: card.lemma,
        reading: card.reading,
        meaning_zh: card.meaning,
        created_at: new Date(start + index * 60_000).toISOString(),
      })),
    )
    .select("id, lemma");
  if (inserted.error || !inserted.data) throw new Error("could not seed cards");
  return { admin, userId, cards: inserted.data };
}

function words(count: number, prefix = "語"): SeedCard[] {
  return Array.from({ length: count }, (_, index) => ({
    lemma: `${prefix}${index + 1}`,
    reading: `ご${index + 1}`,
    meaning: `意思${index + 1}`,
  }));
}

function isRating(route: Route) {
  const request = route.request();
  return (
    request.method() === "POST" &&
    Boolean(request.headers()["next-action"]) &&
    (request.postData() ?? "").includes("stateBefore")
  );
}

async function interceptRatings(page: Page, handle: (route: Route) => Promise<void>) {
  await page.route("**/review", async (route) => {
    if (!isRating(route)) return route.fallback();
    await handle(route);
  });
}

async function startReview(page: Page, count: number) {
  await page.goto("/review");
  await page.getByRole("button", { name: `開始複習（${count} 張）` }).click();
}

async function rate(page: Page, rating: RegExp) {
  await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
  await page.getByRole("button", { name: rating }).click();
}

test("shows the next card at once while a slow rating is saved", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `p1-slow-${Date.now()}@example.com`;
  await signIn(page, email);
  await seedNewCards(email, words(3));

  await interceptRatings(page, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    await route.fallback();
  });
  await startReview(page, 3);
  await expect(page.getByText("語1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();

  const clicked = Date.now();
  await page.getByRole("button", { name: /簡單/ }).click();
  await expect(page.getByText("語2", { exact: true })).toBeVisible();
  expect(Date.now() - clicked).toBeLessThan(300);

  await expect(page.getByText("送出中 1")).toBeVisible({ timeout: 5_000 });
  await shotPair(page, "p1-w3-sending");
  await expect(page.getByText(/送出中/)).toHaveCount(0, { timeout: 10_000 });

  // Again requeues the card on the client by the FSRS learning step.
  await rate(page, /再一次/);
  await expect(page.getByText("語3", { exact: true })).toBeVisible();
  await rate(page, /良好/);
  await expect(page.getByText(/還有 2 張學習中的卡片.*時間到會自動出現/)).toBeVisible();
});

test("keeps unsent ratings, retries them once, and fills in the summary", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const email = `p1-fail-${Date.now()}@example.com`;
  await signIn(page, email);
  const seeded = await seedNewCards(email, words(2));

  // The server saves each rating but the browser never hears back, so every
  // retry reuses the same review_log id.
  let failing = true;
  await interceptRatings(page, async (route) => {
    if (!failing) return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await startReview(page, 2);
  await rate(page, /簡單/);
  await expect(page.getByText("語2", { exact: true })).toBeVisible();

  const banner = page.getByRole("alert").filter({ hasText: "評分沒有送出" });
  await expect(banner).toContainText("1 筆評分沒有送出", { timeout: 30_000 });
  await expect(banner).toContainText("已自動重試 3 次");
  await shotPair(page, "p1-w4-failed");

  await rate(page, /簡單/);
  await expect(page.getByRole("heading", { name: "今天複習完了" })).toBeVisible();
  await expect(page.getByText("2 張", { exact: true })).toBeVisible();
  await expect(page.getByText(/其餘數字會在 \d 筆評分送出後補上/)).toBeVisible({
    timeout: 30_000,
  });
  await shotPair(page, "p1-w5-done-unsent");

  failing = false;
  await page.getByRole("button", { name: "重試" }).click();
  await expect(banner).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText("良好以上")).toBeVisible();
  await expect(page.getByText(/明天到期 \d+ 張 · 已同步/)).toBeVisible();

  for (const card of seeded.cards) {
    const logs = await seeded.admin
      .from("review_log")
      .select("id")
      .eq("card_id", card.id);
    expect(logs.data).toHaveLength(1);
    const state = await seeded.admin
      .from("review_state")
      .select("reps")
      .eq("card_id", card.id)
      .single();
    expect(state.data?.reps).toBe(1);
  }
});

test("other tabs show the new counts and leaving warns only while saving", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `p1-nav-${Date.now()}@example.com`;
  await signIn(page, email);
  await seedNewCards(email, words(5), 3);

  await startReview(page, 3);
  await rate(page, /簡單/);
  await expect(page.getByText("語2", { exact: true })).toBeVisible();
  await expect(page.getByText(/送出中/)).toHaveCount(0);

  await page.getByRole("link", { name: "輸入", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "今日複習" }).getByText("0 張到期 · 2 張新卡"),
  ).toBeVisible({ timeout: 30_000 });

  // The review tab keeps the session where it was.
  await page.getByRole("link", { name: "複習", exact: true }).click();
  await expect(page.getByText("語2", { exact: true })).toBeVisible({ timeout: 30_000 });
  await rate(page, /簡單/);
  await rate(page, /簡單/);
  await expect(page.getByText("已同步")).toBeVisible();
  await page.getByRole("button", { name: "回首頁" }).click();
  await expect(page.getByText("今天沒有要複習的卡片")).toBeVisible();

  // Nothing is waiting: reloading does not ask to leave.
  let asked = 0;
  page.on("dialog", async (dialog) => {
    if (dialog.type() === "beforeunload") asked += 1;
    await dialog.dismiss();
  });
  await page.reload();
  expect(asked).toBe(0);

  await interceptRatings(page, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    await route.fallback().catch(() => undefined);
  });
  await page.getByRole("button", { name: "多學 2 張新卡" }).click();
  await rate(page, /良好/);
  await page.reload({ timeout: 2_000 }).catch(() => undefined);
  await expect.poll(() => asked).toBe(1);
});

test("plays the next card's saved audio without downloading it again", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `p1-audio-${Date.now()}@example.com`;
  await signIn(page, email);
  const seeded = await seedNewCards(email, words(2));
  const second = seeded.cards.find((card) => card.lemma === "語2");
  if (!second) throw new Error("second card was not seeded");
  const clip = await seeded.admin
    .from("audio_clip")
    .insert({
      user_id: seeded.userId,
      text: "ご2",
      text_hash: "a".repeat(64),
      provider: "fake",
      model: "fake",
      voice: "fake",
      r2_key: `${seeded.userId}/p1.wav`,
      bytes: 44,
    })
    .select("id")
    .single();
  if (clip.error || !clip.data) throw new Error("could not seed a clip");
  const linked = await seeded.admin
    .from("card")
    .update({ audio_clip_id: clip.data.id })
    .eq("id", second.id);
  if (linked.error) throw new Error("could not link the clip");

  let downloads = 0;
  await page.route(`**/api/tts/audio/${clip.data.id}`, async (route) => {
    downloads += 1;
    await route.fulfill({ status: 200, contentType: "audio/wav", body: silentWav() });
  });

  await startReview(page, 2);
  await expect(page.getByText("語1", { exact: true })).toBeVisible();
  await expect.poll(() => downloads).toBe(1);
  await rate(page, /良好/);
  await expect(page.getByText("語2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "播放發音" }).click();
  await page.waitForTimeout(500);
  expect(downloads).toBe(1);
});

test("learn more twice shows five unseen new cards each round", async ({ page }) => {
  test.setTimeout(150_000);
  const email = `p1-more-${Date.now()}@example.com`;
  await signIn(page, email);
  await seedNewCards(email, words(16), 5);

  const seen = new Set<string>();
  async function round() {
    for (let index = 0; index < 5; index += 1) {
      const lemma = (await page.locator("p.text-4xl").innerText()).trim();
      expect(seen.has(lemma)).toBe(false);
      seen.add(lemma);
      await rate(page, /簡單/);
    }
    await expect(page.getByRole("heading", { name: "今天複習完了" })).toBeVisible();
  }

  await startReview(page, 5);
  await round();
  await page.getByRole("button", { name: "多學 5 張新卡" }).click();
  await round();
  await page.getByRole("button", { name: "多學 5 張新卡" }).click();
  await round();
  expect(seen.size).toBe(15);
  await expect(page.getByText("良好以上")).toBeVisible();
  await shotPair(page, "p1-w7-done");
});

function silentWav() {
  const buffer = Buffer.alloc(44 + 800);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + 800, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(8000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(800, 40);
  buffer.fill(128, 44);
  return buffer;
}
