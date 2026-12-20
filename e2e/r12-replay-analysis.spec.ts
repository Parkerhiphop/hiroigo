import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Request } from "@playwright/test";

import { formatAppDateTime } from "../src/lib/time";
import { fakeAnalyzeOutput } from "../src/lib/ai/fake";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { shotPair } from "./helpers/shot-pair";
import { signIn } from "./helpers/sign-in";

const sentence = "明日の便に振り替えてもらいましたが、行くわけにはいかない。";
const heading = (page: Page) => page.getByText(/^上次 AI 解析・/);

async function local(page: Page, text: string) {
  await page.goto("/");
  await page.getByLabel("日文").fill(text);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
}

async function historyReplay(page: Page, text: string) {
  await page.goto("/history?kind=input");
  await page
    .getByRole("link")
    .filter({ has: page.getByText(text, { exact: true }) })
    .click();
  await expect(page.getByLabel("日文")).toHaveValue(text);
  await expect(page.getByText(/本機斷詞完成/)).toBeVisible();
}

test("replays the latest analysis from history and recent queries without AI or counts, saves cards and reanalyzes", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `r12-replay-${randomUUID()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const user_id = await userIdByEmail(email);
  const usage = async (kind = "analyze") => {
    const { count, error } = await admin
      .from("usage_event")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user_id)
      .eq("kind", kind);
    expect(error).toBeNull();
    return count;
  };
  const counts = async () => {
    const { data, error } = await admin
      .from("word_lookup")
      .select("id, lookup_count, last_looked_up_at, last_counted_at")
      .eq("user_id", user_id)
      .order("id");
    expect(error).toBeNull();
    return data;
  };

  await local(page, sentence);
  const analyzeRequest = page.waitForRequest(
    (request) =>
      Boolean(request.headers()["next-action"]) &&
      (request.postData() ?? "").includes(sentence) &&
      (request.postData() ?? "").includes("full"),
  );
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  const analyzeAction = (await analyzeRequest).headers()["next-action"];
  expect(analyzeAction).toBeTruthy();
  await expect(page.getByText(`解析完成：${sentence}`)).toBeVisible();
  const { data: first, error } = await admin
    .from("source")
    .select("id, created_at, ai_output")
    .eq("user_id", user_id)
    .eq("raw_input", sentence)
    .single();
  expect(error).toBeNull();
  const stored = fakeAnalyzeOutput(sentence);
  stored.result.summaryZh = "第一次解析的總結";
  stored.result.translationZh = "第一次解析的翻譯";
  expect(
    (await admin.from("source").update({ ai_output: stored }).eq("id", first!.id)).error,
  ).toBeNull();
  // Let the next genuine analysis count under the existing five-minute dedupe rule.
  expect(
    (
      await admin
        .from("word_lookup")
        .update({
          last_counted_at: new Date(Date.now() - 6 * 60_000).toISOString(),
        })
        .eq("user_id", user_id)
    ).error,
  ).toBeNull();

  const before = await counts();
  const beforeUsage = await usage();
  expect(beforeUsage).toBe(1);
  await expect(page.getByRole("tabpanel")).toHaveText(`【譯】${sentence}`);
  expect(await usage("translate")).toBe(1);
  const aiRequests: Request[] = [];
  page.on("request", (request) => {
    if (request.headers()["next-action"] === analyzeAction) aiRequests.push(request);
  });

  await historyReplay(page, sentence);
  await expect(heading(page)).toHaveText(
    "上次 AI 解析・" + formatAppDateTime(first!.created_at),
  );
  await expect(page.getByText("第一次解析的總結")).toBeVisible();
  await expect(page.getByRole("tabpanel")).toHaveText(`【譯】${sentence}`);
  expect(await usage("translate")).toBe(2);
  await page.getByRole("tab", { name: "AI" }).click();
  await expect(page.getByRole("tabpanel")).toHaveText("第一次解析的翻譯");
  for (const section of ["用字", "文法", "句子"]) {
    await expect(page.getByRole("heading", { name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "收藏：振り替える" })).toBeVisible();
  await shotPair(page, "r12-replay");
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(aiRequests).toHaveLength(0);
  expect(await usage()).toBe(beforeUsage);
  expect(await counts()).toEqual(before);

  await page.getByRole("button", { name: "收藏：振り替える" }).click();
  await expect(page.getByText("✓ 已收藏")).toBeVisible();
  // A legacy stored output with no translation still replays the analysis.
  const { translationZh: _translationZh, ...legacyResult } = stored.result;
  void _translationZh;
  expect(
    (
      await admin
        .from("source")
        .update({ ai_output: { ...stored, result: legacyResult } })
        .eq("id", first!.id)
    ).error,
  ).toBeNull();
  await page.goto("/");
  await page
    .getByRole("region", { name: "最近查詢" })
    .getByRole("button", { name: new RegExp(sentence) })
    .click();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText("第一次解析的總結")).toBeVisible();
  await expect(page.getByText("✓ 已收藏")).toBeVisible();
  await expect(page.getByRole("tabpanel")).toHaveText(`【譯】${sentence}`);
  expect(await usage("translate")).toBe(3);
  await page.getByRole("tab", { name: "AI" }).click();
  await expect(page.getByRole("button", { name: "用 AI 翻譯" })).toBeVisible();
  await shotPair(page, "r12-replay-saved");
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(aiRequests).toHaveLength(0);
  expect(await usage()).toBe(beforeUsage);
  expect(await counts()).toEqual(before);

  await page.getByRole("button", { name: "收藏：〜わけにはいかない" }).click();
  await expect(page.getByText("✓ 已收藏")).toHaveCount(2);
  await page.goto("/cards");
  await expect(
    page.getByRole("heading", { name: "〜わけにはいかない", exact: true }),
  ).toBeVisible();

  await historyReplay(page, sentence);
  await expect(heading(page)).toBeVisible();
  await page.getByRole("button", { name: "重新 AI 解析" }).click();
  await expect(page.getByText(`解析完成：${sentence}`)).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  expect(aiRequests).toHaveLength(1);
  expect(await usage()).toBe(beforeUsage! + 1);
  const after = await counts();
  expect(after).toHaveLength(before!.length);
  for (const row of before!) {
    const updated = after!.find((item) => item.id === row.id)!;
    expect(updated.lookup_count).toBe(row.lookup_count + 1);
    expect(updated.last_looked_up_at > row.last_looked_up_at).toBe(true);
  }

  await historyReplay(page, sentence);
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText(`解析完成：${sentence}`)).toBeVisible();
  await expect(page.getByText("第一次解析的總結")).toHaveCount(0);
});

test("replays local-only, partial, and long input records", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `r12-states-${randomUUID()}@example.com`;
  await signIn(page, email);
  const admin = adminClient();
  const user_id = await userIdByEmail(email);

  const onlyLocal = "明日は晴れるかな。";
  await local(page, onlyLocal);
  await historyReplay(page, onlyLocal);
  await expect(page.getByRole("button", { name: "整句交給 AI" })).toBeEnabled();
  await expect(heading(page)).toHaveCount(0);

  const partial = "霞鯨縫を。";
  await local(page, partial);
  await page.getByRole("button", { name: /用 AI 解析沒對到的/ }).click();
  await expect(page.getByRole("button", { name: "收藏：霞鯨縫" })).toBeVisible();
  await historyReplay(page, partial);
  await expect(heading(page)).toBeVisible();
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "收藏：霞鯨縫" }) });
  await expect(row.getByText("AI", { exact: true })).toBeVisible();

  const long = "日本語の文章を読みます。".repeat(21);
  await local(page, long);
  await page.getByRole("button", { name: "整句交給 AI" }).click();
  await expect(page.getByText(`解析完成：${long.slice(0, 80)}`)).toBeVisible();
  // A newer placeholder must not mask the stored AI result.
  expect(
    (
      await admin
        .from("source")
        .update({ created_at: new Date(Date.now() + 60_000).toISOString() })
        .eq("user_id", user_id)
        .eq("raw_input", long)
        .eq("ai_output", "{}")
    ).error,
  ).toBeNull();
  await historyReplay(page, long);
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText(`解析完成：${long.slice(0, 80)}`)).toBeVisible();
});
