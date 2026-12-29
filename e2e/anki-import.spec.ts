import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { adminClient, userIdByEmail } from "./helpers/admin";
import { signIn } from "./helpers/sign-in";
import { maybeShot } from "./helpers/shot";
import { createFileBucket, localAudioDir } from "../src/lib/tts/audio-bucket";
import { wrapPcmAsWav } from "../src/lib/tts/wav";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { formatAppDateTime } from "../src/lib/time";

for (const width of [390, 1280]) {
  test(`shows completed, running, and partial Anki imports at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const email = `anki-${randomUUID()}@example.com`;
    await signIn(page, email);
    const user_id = await userIdByEmail(email);
    const partialId = randomUUID();
    const admin = adminClient();
    const done = new Date("2026-12-08T15:30:00Z").toISOString();
    const result = await admin.from("import_batch").insert(
      [
        {
          user_id,
          filename: "單字書.apkg",
          status: "done",
          finished_at: done,
          mapping: { decks: ["單字書"] },
          counts: { new: 12, processed: 12, total: 12, revlog: 36 },
        },
        {
          user_id,
          filename: "諺語.apkg",
          status: "running",
          mapping: { decks: ["諺語"] },
          counts: { new: 4, processed: 4, total: 10 },
        },
        {
          id: partialId,
          user_id,
          filename: "文法.apkg",
          status: "partial",
          finished_at: done,
          mapping: { decks: ["文法"] },
          counts: { new: 1, failed: 1, processed: 2, total: 2 },
        },
      ],
      { defaultToNull: false },
    );
    expect(result.error).toBeNull();
    expect(
      (
        await admin.from("import_error").insert({
          user_id,
          batch_id: partialId,
          anki_note_id: 1,
          reason: "reading_unresolved",
        })
      ).error,
    ).toBeNull();
    await page.goto("/cards");
    await page.getByRole("link", { name: "匯入紀錄" }).click();
    await expect(page.getByRole("heading", { name: "匯入紀錄" })).toBeVisible();
    await expect(page.getByText("尚未開始", { exact: true })).toBeVisible();
    await expect(
      page.getByText(formatAppDateTime(done), { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", "4");
    await expect(page.getByText("缺少讀音", { exact: true })).toBeVisible();
    await expect(page.getByText("錯誤清單在腳本輸出的報告檔。")).toBeVisible();
    await expect(page.getByRole("button", { name: /CSV/ })).toHaveCount(0);
    await maybeShot(page, `s35b-imports-${width}`);
  });
}

test("plays an imported card and context clip without TTS generation", async ({
  page,
}) => {
  const email = `anki-audio-${randomUUID()}@example.com`;
  await signIn(page, email);
  const user_id = await userIdByEmail(email);
  const admin = adminClient();
  const clipId = randomUUID();
  const hash = "a".repeat(64);
  const key = `${user_id}/${hash}.wav`;
  const bytes = wrapPcmAsWav(new Uint8Array(48_000));
  await createFileBucket(localAudioDir()).put(key, bytes);
  try {
    const deck = await admin
      .from("deck")
      .select("id")
      .eq("user_id", user_id)
      .eq("is_default", true)
      .single();
    expect(deck.error).toBeNull();
    expect(
      (
        await admin.from("audio_clip").insert({
          id: clipId,
          user_id,
          text: "試験",
          provider: "anki",
          model: "anki-import",
          voice: hash,
          text_hash: hash,
          r2_key: key,
          bytes: bytes.length,
        })
      ).error,
    ).toBeNull();
    const card = await admin
      .from("card")
      .insert({
        user_id,
        deck_id: deck.data!.id,
        type: "vocab",
        lemma: "試験",
        reading: "しけん",
        dedupe_key: "fixture",
        audio_clip_id: clipId,
      })
      .select("id")
      .single();
    expect(card.error).toBeNull();
    expect(
      (
        await admin.from("card_context").insert({
          user_id,
          card_id: card.data!.id,
          snippet: "試験を受ける。",
          audio_clip_id: clipId,
        })
      ).error,
    ).toBeNull();

    const generated: string[] = [];
    const downloads: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/tts")
        generated.push(request.url());
      if (
        request.method() === "GET" &&
        request.url().endsWith(`/api/tts/audio/${clipId}`)
      )
        downloads.push(request.url());
    });
    await page.goto(`/cards/${card.data!.id}`);
    const loaded = page.waitForResponse((response) =>
      response.url().endsWith(`/api/tts/audio/${clipId}`),
    );
    await page.getByRole("button", { name: "發音" }).click();
    expect((await loaded).headers()["content-type"]).toBe("audio/wav");
    await expect(page.getByText("正在播放 Anki 音檔。")).toBeVisible();
    await page.reload();
    const contextLoaded = page.waitForResponse((response) =>
      response.url().endsWith(`/api/tts/audio/${clipId}`),
    );
    await page.getByRole("button", { name: "朗讀：試験を受ける。" }).click();
    expect((await contextLoaded).ok()).toBe(true);
    await expect(page.getByText("正在播放 Anki 音檔。")).toBeVisible();

    await page.evaluate(() => {
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        return play.call(this).then(() => {
          if (this.src.startsWith("blob:")) document.body.dataset.ankiReplay = "played";
        });
      };
    });
    await page.getByRole("button", { name: "發音" }).click();
    await expect
      .poll(() => page.evaluate(() => document.body.dataset.ankiReplay))
      .toBe("played");
    expect(downloads).toHaveLength(2);
    expect(generated).toEqual([]);
  } finally {
    await rm(join(localAudioDir(), key), { force: true });
  }
});
