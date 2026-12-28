import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";
import { waitForTriageReady } from "./helpers/triage-ready";
import { startOfNextAppDay } from "../src/lib/time";

test("quick-sorts new cards into first FSRS ratings, with undo", async ({ page }) => {
  test.setTimeout(150_000);
  const email = `r6-${Date.now()}@example.com`;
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
  const seeded = [
    { lemma: "諦める", tags: ["anki", "單字書::N1"] },
    { lemma: "忖度", tags: ["anki", "單字書::N1"] },
    { lemma: "案の定", tags: ["anki", "單字書::N1"] },
    { lemma: "散歩", tags: ["anki", "單字書::N4"] },
    { lemma: "既習", tags: ["anki", "單字書::N1"] },
  ];
  const { data: cards, error } = await admin
    .from("card")
    .insert(
      seeded.map((card, index) => ({
        user_id: userId,
        deck_id: deck.data.id,
        type: "vocab" as const,
        lemma: card.lemma,
        reading: "よみ",
        meaning_zh: `意思${index}`,
        dedupe_key: `r6-${card.lemma}`,
        tags: card.tags,
        jlpt_level: card.lemma === "散歩" ? 4 : 1,
        created_at: new Date(Date.now() - (seeded.length - index) * 1000).toISOString(),
      })),
    )
    .select("id, lemma");
  if (error || !cards) throw error;
  const idOf = (lemma: string) => cards.find((card) => card.lemma === lemma)!.id;

  // 既習 already has progress (as if imported from Anki) and must not be listed.
  const learned = await admin.from("review_state").insert({
    user_id: userId,
    card_id: idOf("既習"),
    template: "recognition",
    state: 2,
    due: new Date(Date.now() + 5 * 86_400_000).toISOString(),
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
  expect(learned.error).toBeNull();

  await page.goto("/review");
  await expect(page.getByText(/還有 4 張沒複習過/)).toBeVisible();
  await page.getByRole("link", { name: "開始分類" }).click();
  await waitForTriageReady(page);
  await expect(page.getByRole("heading", { name: "卡片", exact: true })).toBeVisible();
  await expect(page.getByText(/還有 4 張 · 不會 0/)).toBeVisible();
  await expect(page.getByRole("button", { name: "會：既習", exact: true })).toHaveCount(
    0,
  );

  await page.getByLabel("N 級", { exact: true }).selectOption("1");
  await waitForTriageReady(page, page.getByText("還有 3 張沒分", { exact: true }));
  await expect(page.getByText(/還有 3 張 · 不會 0/)).toBeVisible();
  await expect(page.getByRole("button", { name: "會：散歩", exact: true })).toHaveCount(
    0,
  );

  // Expanding shows the meaning without rating.
  await page.getByRole("button", { name: /^諦める/ }).click();
  await expect(page.getByText("意思0")).toBeVisible();
  await shotPair(page, "r6-triage-list");

  await page.getByRole("button", { name: "會：諦める", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "會：諦める", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/還有 2 張 · 不會 0/)).toBeVisible();
  await expect
    .poll(
      async () =>
        (await admin.from("review_log").select("id").eq("card_id", idOf("諦める"))).data
          ?.length,
    )
    .toBe(1);
  const easy = await admin
    .from("review_state")
    .select("due")
    .eq("card_id", idOf("諦める"))
    .single();
  expect(Date.parse(easy.data!.due)).toBeGreaterThanOrEqual(
    startOfNextAppDay(new Date()).getTime(),
  );
  const log = await admin
    .from("review_log")
    .select("source")
    .eq("card_id", idOf("諦める"))
    .single();
  expect(log.data?.source).toBe("triage");

  const againButton = page.getByRole("button", { name: "不會：忖度", exact: true });
  await againButton.click();
  await expect(againButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "還有 1 張" })).toContainText(
    "不會 1 · 模糊 0 · 會 1",
  );
  await shotPair(page, "r6-triage-undo");
  await expect
    .poll(
      async () =>
        (await admin.from("review_state").select("id").eq("card_id", idOf("忖度"))).data
          ?.length,
    )
    .toBe(1);
  await againButton.click();
  await expect(againButton).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(
      async () =>
        (await admin.from("review_state").select("id").eq("card_id", idOf("忖度"))).data
          ?.length,
    )
    .toBe(0);

  // 不會 puts the card into today's review.
  await page.getByRole("button", { name: "不會：忖度", exact: true }).click();
  await page.getByRole("button", { name: "模糊：案の定", exact: true }).click();
  await expect(page.getByText("這個範圍的新卡都看完了")).toBeVisible();
  await shotPair(page, "r6-triage-done");

  await expect
    .poll(
      async () =>
        (await admin.from("review_log").select("id").eq("user_id", userId)).data?.length,
    )
    .toBe(3);
  const again = await admin
    .from("review_state")
    .select("state")
    .eq("card_id", idOf("忖度"))
    .single();
  expect(again.data?.state).toBe(1);
  // Triage did not use today's new-card quota: 散歩 is still offered as new.
  await page.goto("/cards");
  await page.getByRole("button", { name: "選取", exact: true }).click();
  await page.getByRole("checkbox", { name: "選取：既習" }).check();
  const toolbar = page.getByRole("region", { name: "選取工具列" });
  await expect(toolbar.getByText("選到的卡都複習過了")).toBeVisible();
  for (const name of ["不會", "模糊", "會"]) {
    await expect(toolbar.getByRole("button", { name, exact: true })).toBeDisabled();
  }
  await page.goto("/review");
  await expect(page.getByText(/還有 1 張沒複習過/)).toBeVisible();
});
