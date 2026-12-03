import { mkdirSync } from "node:fs";

import type { Page } from "@playwright/test";

const DIR = "/opt/cursor/artifacts/s3a";

export async function shotPair(page: Page, name: string) {
  mkdirSync(DIR, { recursive: true });
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({ path: `${DIR}/${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${DIR}/${name}-desktop.png`, fullPage: true });
}
