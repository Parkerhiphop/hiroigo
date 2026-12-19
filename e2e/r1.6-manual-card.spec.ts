import { expect, test, type Page } from "@playwright/test";

import { dedupeKeyForCard } from "../src/lib/cards/dedupe";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const SENTINEL = "e2e-translate-key-sentinel";

function field(page: Page, label: string) {
  return page.getByLabel(label, { exact: true });
}

test("creates a card by hand with Google Translate when the dictionary has nothing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `manual-card-${Date.now()}@example.com`;
  const leaked: string[] = [];
  page.on("response", async (response) => {
    const type = response.headers()["content-type"] ?? "";
    if (!/javascript|json|html|text\/x-component/u.test(type)) return;
    const body = await response.text().catch(() => "");
    if (body.includes(SENTINEL)) leaked.push(response.url());
  });
  page.on("request", (request) => {
    if ((request.url() + (request.postData() ?? "")).includes(SENTINEL)) {
      leaked.push(request.url());
    }
  });
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, email);
  await page.goto("/");
  await page.request.get("/api/e2e/ai-calls?reset=1");
  const input = page.getByRole("textbox", { name: "日文" });

  // Acceptance 1–2: D6 offers manual entry, and kana fills the reading.
  await input.fill("ぬぺぽぴ");
  await expect(page.getByText("沒有符合的卡片，字典也查不到")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "用 AI 解析", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("會呼叫 AI，計入用量", { exact: true })).toBeVisible();
  await shotPair(page, "manual-entry");
  await page.getByRole("button", { name: "手動建卡", exact: true }).click();
  await expect(page.getByRole("button", { name: "改用 AI 解析" })).toBeVisible();
  await expect(field(page, "寫法")).toHaveValue("ぬぺぽぴ");
  await expect(field(page, "讀音")).toHaveValue("ぬぺぽぴ");
  await expect(field(page, "中文意思")).toHaveValue("");

  // Acceptance 7: an empty meaning is refused with a message.
  await page.getByRole("button", { name: "新增卡片" }).click();
  await expect(page.getByText("請填寫中文意思")).toBeVisible();
  await shotPair(page, "manual-invalid");

  // Acceptance 6: a failing translation leaves the fields for the user.
  await field(page, "寫法").fill("訳せない");
  await page.getByRole("button", { name: "Google 翻譯" }).click();
  await expect(page.getByText("翻譯失敗，請自己填中文意思")).toBeVisible();
  await expect(field(page, "中文意思")).toHaveValue("");
  await shotPair(page, "manual-translate-failed");
  await field(page, "寫法").fill("ぬぺぽぴ");
  await field(page, "中文意思").fill("測試用的字");
  await page.getByRole("button", { name: "新增卡片" }).click();
  await expect(page.getByText("✓ 已加入")).toBeVisible();

  // Acceptance 3: the tokenizer fills the reading for a kanji word.
  const writing = "霞鯨縫";
  const reading = "かすみくじらぬい";
  const example = `週末は${writing}で忙しい。`;
  await input.fill(writing);
  await page.getByRole("button", { name: "手動建卡", exact: true }).click();
  await expect(field(page, "讀音")).toHaveValue(reading);

  // Acceptance 9: speak buttons follow their fields.
  const speakExample = page.getByRole("button", { name: "發音：例句" });
  await expect(speakExample).toBeDisabled();
  const ttsRequest = page.waitForRequest(
    (request) => request.url().endsWith("/api/tts") && request.method() === "POST",
  );
  await page.getByRole("button", { name: "發音：單字" }).click();
  expect((await ttsRequest).postData()).toContain(reading);
  await field(page, "例句（選填）").fill(example);
  await expect(speakExample).toBeEnabled();

  // Acceptance 4–5: translate fills both Chinese fields, then save directly.
  await page.getByRole("button", { name: "Google 翻譯" }).click();
  await expect(field(page, "中文意思")).toHaveValue(`【譯】${writing}`);
  await expect(field(page, "例句中文（選填）")).toHaveValue(`【譯】${example}`);
  await expect(page.getByText("Google 翻譯結果，請確認後再新增")).toBeVisible();
  await shotPair(page, "manual-translated");
  await page.getByRole("button", { name: "新增卡片" }).click();
  await expect(page.getByText("✓ 已加入")).toBeVisible();
  await expect(page.getByRole("button", { name: "改用 AI 解析" })).toBeVisible();
  await shotPair(page, "manual-added");
  await page.getByRole("link", { name: "查看卡片" }).click();
  await expect(page.getByRole("heading", { name: writing, exact: true })).toBeVisible();
  await expect(page.getByText(`【譯】${writing}`)).toBeVisible();
  await expect(page.getByText(example, { exact: true })).toBeVisible();
  await expect(page.getByText(`【譯】${example}`)).toBeVisible();
  await expect(page.getByText("查 1")).toBeVisible();

  // Acceptance 11: each translate press is logged.
  const userId = await userIdByEmail(email);
  const { data: usage, error } = await adminClient()
    .from("usage_event")
    .select("provider, input_tokens, est_cost")
    .eq("user_id", userId)
    .eq("kind", "translate")
    .order("created_at");
  expect(error).toBeNull();
  expect(usage?.map(({ input_tokens }) => input_tokens)).toEqual([4, 14]);
  expect(usage?.every(({ provider }) => provider === "fake")).toBe(true);
  expect(Number(usage?.[1]?.est_cost)).toBeCloseTo(14 * 0.00002, 8);

  // No AI was called anywhere in the manual flow.
  expect(await (await page.request.get("/api/e2e/ai-calls")).json()).toMatchObject({
    calls: 0,
  });

  // Acceptance 12: the server key never reaches the browser.
  await page.goto("/");
  const scripts = await page
    .locator("script[src]")
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLScriptElement).src));
  for (const src of scripts) {
    expect(await (await page.request.get(src)).text()).not.toContain(SENTINEL);
  }
  expect(leaked).toEqual([]);
});

test("a duplicate manual card links to the existing one", async ({ page }) => {
  test.setTimeout(90_000);
  const email = `manual-dup-${Date.now()}@example.com`;
  await signIn(page, email);
  await page.goto("/");
  await page.getByRole("textbox", { name: "日文" }).fill("ぽぽぬぺ");
  await page.getByRole("button", { name: "手動建卡", exact: true }).click();
  await field(page, "中文意思").fill("重複測試");

  // Acceptance 8: the card appears (e.g. from another tab) before this form saves.
  const admin = adminClient();
  const userId = await userIdByEmail(email);
  const { data: deck } = await admin
    .from("deck")
    .select("id")
    .eq("user_id", userId)
    .single();
  const { error } = await admin.from("card").insert({
    type: "vocab",
    lemma: "ぽぽぬぺ",
    reading: "ぽぽぬぺ",
    meaning_zh: "先存的",
    user_id: userId,
    deck_id: deck!.id,
    dedupe_key: dedupeKeyForCard({
      type: "vocab",
      lemma: "ぽぽぬぺ",
      reading: "ぽぽぬぺ",
    }),
  });
  expect(error).toBeNull();

  await page.getByRole("button", { name: "新增卡片" }).click();
  await expect(page.getByText("已經有這張卡")).toBeVisible();
  await expect(page.getByRole("button", { name: "改用 AI 解析" })).toBeVisible();
  await expect(page.getByRole("link", { name: "查看", exact: true })).toHaveAttribute(
    "href",
    /\/cards\/[\w-]+\?from=%2F$/,
  );
  await shotPair(page, "manual-duplicate");
  const { count } = await admin
    .from("card")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  expect(count).toBe(1);
});
