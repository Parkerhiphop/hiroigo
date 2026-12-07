import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

test("reviews due cards online and shows the empty states", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `review-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "今日複習" })).toBeVisible();
  await expect(page.getByText("先到解析頁收藏幾張卡")).toBeVisible();
  await expect(page.getByRole("button", { name: /開始複習/ })).toHaveCount(0);
  await expect(page.getByText("JST")).toHaveCount(0);
  await shotPair(page, "review-empty-none");

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("諦める");
  await page.getByLabel("讀音").fill("あきらめる");
  await page.getByLabel("中文意思").fill("放棄");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/cards/new");
  await page.getByText("文法", { exact: true }).click();
  await page.getByLabel("句型").fill("〜わけにはいかない");
  await page.getByLabel("中文意思").fill("不能");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: cards, error } = await admin
    .from("card")
    .select("id, lemma")
    .eq("user_id", userId);
  if (error || !cards) throw new Error("could not load the seeded cards");
  const vocab = cards.find((card) => card.lemma === "諦める");
  if (!vocab) throw new Error("vocab card was not saved");
  const due = new Date().toISOString();
  const seeded = await admin.from("review_state").insert({
    user_id: userId,
    card_id: vocab.id,
    template: "recognition",
    state: 2,
    due,
    stability: 5,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 1,
    reps: 2,
    lapses: 0,
    learning_steps: 0,
    last_review: new Date(Date.now() - 86_400_000).toISOString(),
    fsrs_version: "ts-fsrs@5.4.2/FSRS-6",
  });
  if (seeded.error) throw new Error("could not seed a due card");

  await page.goto("/review");
  await expect(page.getByText("到期", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "開始複習（2 張）" })).toBeVisible();
  await expect(page.getByText("已同步")).toBeVisible();
  await shotPair(page, "review-home");

  await page.getByRole("button", { name: "開始複習（2 張）" }).click();
  await expect(page.getByText("諦める")).toBeVisible();
  await expect(page.getByText("意思：放棄")).toHaveCount(0);
  await shotPair(page, "review-front");

  await page.keyboard.press(" ");
  await expect(page.getByText("意思：放棄")).toBeVisible();
  await expect(page.getByRole("button", { name: /再一次/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /簡單/ })).toBeVisible();
  const again = page.getByRole("button", { name: /再一次/ });
  await again.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /困難/ })).toBeFocused();
  await shotPair(page, "review-back");

  await page.keyboard.press("4");
  await expect(page.getByText("〜わけにはいかない")).toBeVisible();
  await expect(page.getByText("意思：不能")).toHaveCount(0);
  await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
  await expect(page.getByText("意思：不能")).toBeVisible();
  await page.getByRole("button", { name: /簡單/ }).click();

  await expect(page.getByRole("heading", { name: "今天複習完了" })).toBeVisible();
  await expect(page.getByText("良好以上")).toBeVisible();
  await expect(page.getByText("已同步")).toBeVisible();
  await shotPair(page, "review-done");

  await page.getByRole("button", { name: "回首頁" }).click();
  await expect(page.getByText("今天沒有要複習的卡片")).toBeVisible();
  await expect(page.getByRole("button", { name: /開始複習/ })).toHaveCount(0);
  await shotPair(page, "review-empty-done");
});

test("sync keeps the newest state across concurrent submissions and retries", async ({
  page,
}) => {
  const email = `review-sync-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("諦める");
  await page.getByLabel("讀音").fill("あきらめる");
  await page.getByLabel("中文意思").fill("放棄");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: card, error } = await admin
    .from("card")
    .select("id")
    .eq("user_id", userId)
    .single();
  if (error || !card) throw new Error("could not load the review card");

  const older = {
    id: crypto.randomUUID(),
    cardId: card.id,
    template: "recognition",
    rating: 3,
    stateBefore: 0,
    stateAfter: 2,
    reviewedAt: "2026-12-07T01:00:00.000Z",
    dueBefore: "2026-12-07T01:00:00.000Z",
    dueAfter: "2026-12-08T01:00:00.000Z",
    stabilityAfter: 1,
    difficultyAfter: 5,
    scheduledDays: 1,
    elapsedDays: 0,
    reps: 1,
    lapses: 0,
    learningSteps: 0,
    durationMs: null,
  };
  const newer = {
    ...older,
    id: crypto.randomUUID(),
    reviewedAt: "2026-12-07T02:00:00.000Z",
    dueAfter: "2026-12-10T02:00:00.000Z",
    reps: 2,
  };

  async function sync(log: typeof older, duplicate: boolean) {
    const response = await page.request.post("/api/review/sync", {
      data: { logs: [log] },
    });
    expect(response.ok()).toBe(true);
    expect(await response.json()).toEqual({
      results: [{ id: log.id, ok: true, duplicate }],
    });
  }

  await Promise.all([sync(newer, false), sync(older, false)]);
  await sync({ ...older, reviewedAt: "2026-12-07T03:00:00.000Z", reps: 99 }, true);

  const state = await admin
    .from("review_state")
    .select("last_review, due, reps")
    .eq("card_id", card.id)
    .single();
  expect(state.error).toBeNull();
  expect(state.data?.reps).toBe(newer.reps);
  expect(Date.parse(state.data?.last_review ?? "")).toBe(Date.parse(newer.reviewedAt));
  expect(Date.parse(state.data?.due ?? "")).toBe(Date.parse(newer.dueAfter));

  const logs = await admin.from("review_log").select("id").eq("card_id", card.id);
  expect(logs.error).toBeNull();
  expect(logs.data?.map(({ id }) => id).sort()).toEqual([older.id, newer.id].sort());
});

test("waits for a learning step after Again and lets the user end early", async ({
  page,
}) => {
  const email = `review-wait-${Date.now()}@example.com`;
  await signIn(page, email);

  await page.goto("/cards/new");
  await page.getByLabel("字典形").fill("諦める");
  await page.getByLabel("讀音").fill("あきらめる");
  await page.getByLabel("中文意思").fill("放棄");
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page).toHaveURL(/\/cards$/);

  await page.goto("/review");
  await page.getByRole("button", { name: "開始複習（1 張）" }).click();
  await expect(page.getByText("諦める", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "顯示答案（空白鍵）" }).click();
  await page.getByRole("button", { name: /再一次/ }).click();

  await expect(page.getByText(/還有 1 張學習中的卡片.*時間到會自動出現/)).toBeVisible();
  await expect(page.getByText("諦める", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "先到這裡" }).click();
  await expect(page.getByRole("heading", { name: "今天複習完了" })).toBeVisible();
  await expect(page.getByText("1 張", { exact: true })).toBeVisible();
});
