import { expect, test, type Page, type Response } from "@playwright/test";

import { signIn } from "./helpers/sign-in";
import { waitForStoredSpeech } from "./helpers/tts";

test.describe.configure({ timeout: 90_000 });

const sentences = ["朝になりました。", "電車に乗ります。", "駅に着きました。"];
const passage = sentences.join("\n");

function observe(page: Page) {
  const posts: { text: string; stream?: boolean; regenerate?: boolean }[] = [];
  const gets: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/tts" && request.method() === "POST")
      posts.push(request.postDataJSON());
    if (path.startsWith("/api/tts/audio/") && request.method() === "GET") gets.push(path);
  });
  return { posts, gets };
}

const streamed = (response: Response) =>
  new URL(response.url()).pathname === "/api/tts" &&
  response.request().method() === "POST" &&
  response.request().postDataJSON().stream === true;

const play = (page: Page) => page.getByRole("button", { name: "播放", exact: true });
const stop = (page: Page) => page.getByRole("button", { name: "停止", exact: true });
const draft = (page: Page) => page.getByLabel("朗讀文字");
const ai = (page: Page) => page.getByText("正在使用 AI 語音。");

test.beforeEach(async ({ page }, info) => {
  await page.setExtraHTTPHeaders({ "x-tts-provider": "fake" });
  await signIn(page, `p3-${info.testId}-${Date.now()}@example.com`);
  await page.goto("/shadowing");
});

test("one streamed POST, no GET, memory replay and stored replay after reload", async ({
  page,
}) => {
  const { posts, gets } = observe(page);
  await page.getByRole("button", { name: "唸整段" }).click();
  await draft(page).fill(sentences[0]);
  const generated = page.waitForResponse(streamed);
  await play(page).click();
  expect((await generated).headers()["x-tts-synthesized"]).toBe("true");
  await expect(ai(page)).toBeVisible();
  await expect(play(page)).toBeEnabled();
  const replay = page.waitForFunction(() => document.body.dataset.ttsReplay === "played");
  await page.evaluate(() => {
    const playAudio = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      return playAudio.call(this).then(() => {
        if (this.src.startsWith("blob:")) document.body.dataset.ttsReplay = "played";
      });
    };
  });
  await play(page).click();
  await replay;
  await expect(play(page)).toBeEnabled();
  expect(posts).toHaveLength(1);
  expect(gets).toEqual([]);
  await waitForStoredSpeech(page, sentences[0]);

  await page.reload();
  const stored = page.waitForResponse(streamed);
  await play(page).click();
  expect((await stored).headers()["x-tts-synthesized"]).toBe("false");
  expect(posts).toHaveLength(2);
  expect(gets).toEqual([]);
});

test("segment playback preloads only the next sentence", async ({ page }) => {
  const { posts } = observe(page);
  await draft(page).fill(passage);
  await page.getByRole("button", { name: "分段唸" }).click();
  await page.getByLabel("句間停頓").fill("3");
  await play(page).click();
  await expect(ai(page)).toBeVisible();
  await expect.poll(() => posts.map(({ text }) => text)).toEqual(sentences.slice(0, 2));
  await expect(page.getByText("第 1 / 3 句")).toBeVisible();
  const thirdRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/tts" &&
      request.method() === "POST" &&
      request.postDataJSON().text === sentences[2],
  );
  await expect(page.getByText("第 2 / 3 句")).toBeVisible();
  await thirdRequest;
  await expect.poll(() => posts.map(({ text }) => text)).toEqual(sentences);
  await expect(play(page)).toBeEnabled();
  expect(posts.map(({ text }) => text)).toEqual(sentences);
});

test("whole, loop switched on before audio starts, and practice do not preload", async ({
  page,
}) => {
  const { posts } = observe(page);
  await draft(page).fill(passage);
  await page.getByRole("button", { name: "唸整段" }).click();
  await play(page).click();
  await expect(ai(page)).toBeVisible();
  await expect(play(page)).toBeEnabled();
  expect(posts.map(({ text }) => text)).toEqual([passage.replaceAll("\n", " ")]);

  await page.getByRole("button", { name: "分段唸" }).click();
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.body.dataset.ttsLoopStarted = "true";
      start.apply(this, args);
    };
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/tts", async (route) => {
    await gate;
    await route.continue();
  });
  await play(page).click();
  await page.getByRole("button", { name: "重複這句" }).click();
  release();
  await expect
    .poll(() => page.evaluate(() => document.body.dataset.ttsLoopStarted))
    .toBe("true");
  await waitForStoredSpeech(page, sentences[0]);
  expect(posts).toHaveLength(2);
  await stop(page).click();
  await page.getByRole("button", { name: "重複這句" }).click();

  await page.getByRole("button", { name: sentences[1], exact: true }).click();
  await expect.poll(() => posts.length).toBe(3);
  await expect(play(page)).toBeEnabled();
  expect(posts.slice(1).map(({ text }) => text)).toEqual(sentences.slice(0, 2));
});

test("regenerates once and replays the replacement object URL", async ({ page }) => {
  const { posts } = observe(page);
  await page.evaluate(() => {
    const playAudio = HTMLAudioElement.prototype.play;
    document.body.dataset.ttsUrls = "[]";
    HTMLAudioElement.prototype.play = function () {
      if (this.src.startsWith("blob:")) {
        const urls = JSON.parse(document.body.dataset.ttsUrls ?? "[]") as string[];
        document.body.dataset.ttsUrls = JSON.stringify([...urls, this.src]);
      }
      return playAudio.call(this);
    };
  });
  await draft(page).fill(sentences[0]);
  await page.getByLabel("語速").fill("1.25");
  const urls = () =>
    page.evaluate(() => JSON.parse(document.body.dataset.ttsUrls ?? "[]") as string[]);
  await play(page).click();
  await expect.poll(async () => (await urls()).length).toBe(1);
  const [original] = await urls();
  await expect(play(page)).toBeEnabled();
  await page.getByRole("button", { name: /^重新生成：/ }).click();
  await expect.poll(async () => (await urls()).length).toBe(2);
  const [, replacement] = await urls();
  expect(replacement).not.toBe(original);
  await expect(play(page)).toBeEnabled();
  await play(page).click();
  await expect.poll(urls).toEqual([original, replacement, replacement]);
  expect(posts.map(({ regenerate }) => regenerate)).toEqual([false, true]);
});

test("saves generation when playback stops and the page leaves during download", async ({
  page,
}) => {
  await draft(page).fill(sentences[0]);
  const generated = page.waitForResponse(streamed);
  await play(page).click();
  expect((await generated).headers()["x-tts-synthesized"]).toBe("true");
  await stop(page).click();
  await page.reload();
  await waitForStoredSpeech(page, sentences[0]);
  const stored = page.waitForResponse(streamed);
  await play(page).click();
  expect((await stored).headers()["x-tts-synthesized"]).toBe("false");
});
