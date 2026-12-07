import { describe, expect, test } from "vitest";

import { reviewFaces } from "@/lib/review/faces";

describe("reviewFaces", () => {
  test("shows a vocab word on the front and the reading on the back", () => {
    const faces = reviewFaces({
      type: "vocab",
      lemma: "諦める",
      reading: "あきらめる",
      pattern: null,
      text: null,
      meaningZh: "放棄",
      notes: "和諦めがつく一起記",
      snippet: "試験を諦める。",
      translation: "放棄考試。",
    });
    expect(faces.template).toBe("recognition");
    expect(faces.front).toBe("諦める");
    expect(faces.front).not.toContain("放棄");
    expect(faces.reading).toBe("あきらめる");
    expect(faces.meaning).toBe("放棄");
    expect(faces.example).toBe("試験を諦める。");
    expect(faces.spokenFront).toBe("あきらめる");
  });

  test("blanks the grammar pattern when the example contains it", () => {
    const faces = reviewFaces({
      type: "grammar",
      lemma: null,
      reading: null,
      pattern: "〜わけにはいかない",
      text: null,
      meaningZh: "不能",
      notes: null,
      snippet: "今さら断るわけにはいかない。",
      translation: "事到如今沒辦法拒絕。",
    });
    expect(faces.cloze).toBe(true);
    expect(faces.front).toBe("今さら断る＿＿。");
    expect(faces.front).not.toContain("わけにはいかない");
    expect(faces.headline).toBe("〜わけにはいかない");
    expect(faces.example).toBe("今さら断るわけにはいかない。");
  });

  test("falls back to pattern then meaning when a grammar card has no example", () => {
    const faces = reviewFaces({
      type: "grammar",
      lemma: null,
      reading: null,
      pattern: "〜わけにはいかない",
      text: null,
      meaningZh: "不能",
      notes: null,
      snippet: null,
      translation: null,
    });
    expect(faces.cloze).toBe(false);
    expect(faces.label).toBe("文法 · 句型 → 意思");
    expect(faces.front).toBe("〜わけにはいかない");
    expect(faces.meaning).toBe("不能");
    expect(faces.example).toBeNull();
  });

  test("keeps the pattern on the front when the example does not contain it", () => {
    const faces = reviewFaces({
      type: "grammar",
      lemma: null,
      reading: null,
      pattern: "〜わけにはいかない",
      text: null,
      meaningZh: "不能",
      notes: null,
      snippet: "別の文です。",
      translation: null,
    });
    expect(faces.front).toBe("〜わけにはいかない");
    expect(faces.cloze).toBe(false);
  });
});
