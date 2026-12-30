import { expect, test } from "@playwright/test";

test("unauthenticated visit redirects to sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page).toHaveTitle("登入 · 拾い語");
  await expect(page.getByRole("link", { name: "拾い語" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "登入" })).toBeVisible();
  await expect(page.getByRole("button", { name: "寄送登入連結" })).toBeVisible();
  await expect(page.getByRole("button", { name: "使用 Google 繼續" })).toBeVisible();
  await expect(page.getByRole("button", { name: "使用 Passkey 登入" })).toBeVisible();
});

test("PWA assets are served and not redirected to sign-in", async ({ request }) => {
  const worker = await request.get("/sw.js");
  expect(worker.status()).toBe(200);
  expect(worker.headers()["content-type"] ?? "").toContain("javascript");
  expect(await worker.text()).toContain("service worker");

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  const body = (await manifest.json()) as {
    name?: string;
    short_name?: string;
    display?: string;
  };
  expect(body.name).toBe("拾い語");
  expect(body.short_name).toBe("拾い語");
  expect(body.display).toBe("standalone");

  const tts = await request.post("/api/tts", {
    data: { text: "こんにちは" },
    maxRedirects: 0,
  });
  expect([301, 302, 303, 307, 308]).toContain(tts.status());
  expect(tts.headers().location ?? "").toContain("/sign-in");

  const icon = await request.get("/icons/icon-192.png");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"] ?? "").toContain("image/png");
});

test("the Android app association file is public JSON", async ({ request }) => {
  const response = await request.get("/.well-known/assetlinks.json", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toContain("application/json");
  const [statement] = await response.json();
  expect(statement.target.package_name).toBe("io.github.parkerhiphop.hiroigo");
});
