import { test, type Page } from "@playwright/test";

export async function shotPair(page: Page, name: string) {
  const testInfo = test.info();
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath(`${name}-mobile.png`),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath(`${name}-desktop.png`),
    fullPage: true,
  });
}
