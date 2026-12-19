import { expect, test } from "vitest";

import { getCardBackLink } from "./back-link";

test.each([
  ["/", "/", "← 首頁"],
  ["/history?kind=vocab", "/history?kind=vocab", "← 查詢紀錄"],
  ["/history", "/history", "← 查詢紀錄"],
  ["/cards?tag=x", "/cards?tag=x", "← 卡片庫"],
  [undefined, "/cards", "← 卡片庫"],
  ["//evil.com", "/cards", "← 卡片庫"],
  ["https://x", "/cards", "← 卡片庫"],
  ["/settings", "/cards", "← 卡片庫"],
  [["/", "/cards?tag=x"], "/cards", "← 卡片庫"],
])("resolves card back navigation from %j", (from, href, label) => {
  expect(getCardBackLink(from)).toEqual({ href, label });
});
