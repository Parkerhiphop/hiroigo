import { describe, expect, test } from "vitest";

import manifest from "@/app/manifest";

describe("web app manifest", () => {
  test("uses the installed name 拾い語", () => {
    const body = manifest();
    expect(body.name).toBe("拾い語");
    expect(body.short_name).toBe("拾い語");
    expect(body.display).toBe("standalone");
  });
});
