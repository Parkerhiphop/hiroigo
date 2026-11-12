import { describe, expect, test } from "vitest";

import {
  currentVersion,
  withNewCurrent,
  withRestored,
  type VersionSnapshot,
} from "@/lib/interview/versions";

const history: VersionSnapshot[] = [
  { id: "ja-old", lang: "ja", isCurrent: false },
  { id: "ja-now", lang: "ja", isCurrent: true },
  { id: "en-now", lang: "en", isCurrent: true },
];

describe("answer versions", () => {
  test("a new save is the only current row for that language", () => {
    const next = withNewCurrent(history, {
      id: "ja-new",
      lang: "ja",
      isCurrent: false,
    });
    expect(next.filter((version) => version.lang === "ja" && version.isCurrent)).toEqual([
      { id: "ja-new", lang: "ja", isCurrent: true },
    ]);
    expect(currentVersion(next, "en")?.id).toBe("en-now");
  });

  test("restore makes that row current and leaves the other language", () => {
    const next = withRestored(history, "ja-old");
    expect(currentVersion(next, "ja")?.id).toBe("ja-old");
    expect(currentVersion(next, "en")?.id).toBe("en-now");
    expect(next.filter((version) => version.isCurrent)).toHaveLength(2);
  });

  test("an unknown id does not change the history", () => {
    expect(withRestored(history, "missing")).toEqual(history);
  });
});
