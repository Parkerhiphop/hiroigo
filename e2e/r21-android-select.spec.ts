import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

test("the Android app association file is public JSON", async ({ request }) => {
  const response = await request.get("/.well-known/assetlinks.json", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toContain("application/json");
  const [statement] = await response.json();
  expect(statement.target.package_name).toBe("io.github.parkerhiphop.hiroigo");
});

test("selected text is looked up and recorded once, without AI analysis", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const sentence = "明日の便に振り替えて&もらう#1。";
  const email = `r21-select-${randomUUID()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const user_id = await userIdByEmail(email);
  const lookups = async () => {
    const { data, error } = await admin
      .from("word_lookup")
      .select("id, lemma_key, lookup_count, last_looked_up_at")
      .eq("user_id", user_id)
      .order("id");
    expect(error).toBeNull();
    return data!;
  };

  await page.goto(`/?q=${encodeURIComponent(sentence)}&from=select`);
  await expect(page.getByLabel("日文")).toHaveValue(sentence);
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
  const recorded = await lookups();
  expect(recorded.filter((row) => row.lemma_key === sentence)).toHaveLength(1);
  await shotPair(page, "r21-select-sentence");

  await expect(page.getByRole("tabpanel")).toBeVisible();
  await expect(page).not.toHaveURL(/from=select/);
  await page.reload();
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
  expect(await lookups()).toEqual(recorded);

  const { count, error } = await admin
    .from("usage_event")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user_id)
    .eq("kind", "analyze");
  expect(error).toBeNull();
  expect(count).toBe(0);
});
