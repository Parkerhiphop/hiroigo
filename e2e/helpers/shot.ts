import type { Page } from "@playwright/test";

export async function maybeShot(page: Page, name: string) {
  const dir = process.env.S1_SCREENSHOT_DIR;
  if (!dir) return;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page.screenshot({ path: `${dir}/${name}.png` });
}
