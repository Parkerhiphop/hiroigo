import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

test("the Android app and the website name each other", () => {
  const [statement] = JSON.parse(read("public/.well-known/assetlinks.json"));
  expect(statement.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
  expect(statement.target.namespace).toBe("android_app");

  const gradle = read("android/app/build.gradle.kts");
  expect(gradle).toContain(`applicationId = "${statement.target.package_name}"`);
  for (const fingerprint of statement.target.sha256_cert_fingerprints) {
    expect(fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  }

  const worker = read("wrangler.jsonc").match(
    /https:\/\/hiroigo\.[\w.]+workers\.dev/,
  )![0];
  expect(gradle).toContain(`val siteOrigin = "${worker}"`);
});
