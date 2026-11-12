import { describe, expect, test } from "vitest";

import { categoryFromFileName, categoryFromLabel } from "@/lib/interview/category";
import { planImport, type StoredQuestion } from "@/lib/interview/import-plan";
import {
  parseInterviewFiles,
  parseInterviewMarkdown,
  renderWikilinks,
} from "@/lib/interview/parse-markdown";

const example = [
  "## 自己紹介をお願いします",
  "請簡單自我介紹（1 分鐘版）",
  "",
  "- 關鍵字：",
  "\t- チャン・チェンイ",
  "\t- → フルスタック6年",
  "- 日文話稿：",
  "\t- [ ] 之後有其他公司可以設定專門的自我介紹",
  "\t- 現行版（リクルート面談 Q1）：",
  "\t\t> はじめまして、チャン・チェンイと申します。",
  "\t\t> フルスタックエンジニアとして、約6年の経験があります。",
  "- 英文話稿：",
  "\t- 現行版 v3（Rakuten ISG 練習）：",
  "\t\t> Hi, I'm Chang Cheng-Yi. Please call me Parker.",
  "\t- v2（已被 v3 取代）：",
  "\t\t> Hi, I'm Chang Cheng-Yi.",
  "- 待確認：（無）",
  "- 來源：[[GrokBot/Interviewer/リクルート初回面談 2026-11-04|リクルート初回面談 Q1]]",
].join("\n");

describe("category labels", () => {
  test("strips a leading number and says 就活", () => {
    expect(categoryFromLabel("1 學經歷與求職問答")).toBe("學經歷與就活問答");
    expect(categoryFromLabel("01. 志望動機")).toBe("志望動機");
    expect(categoryFromFileName("1 學經歷與求職問答.md")).toBe("學經歷與就活問答");
  });
});

describe("renderWikilinks", () => {
  test("uses the alias when one is written", () => {
    expect(renderWikilinks("見 [[Note/Page|顯示文字]] 與 [[Bare]]")).toBe(
      "見 顯示文字 與 Bare",
    );
  });
});

describe("parseInterviewMarkdown", () => {
  test("reads the sample note, including labelled versions", () => {
    const [question] = parseInterviewMarkdown("1 學經歷與求職問答.md", example);
    expect(question).toMatchObject({
      category: "學經歷與就活問答",
      textJa: "自己紹介をお願いします",
      textZh: "請簡單自我介紹（1 分鐘版）",
      keywords: "チャン・チェンイ\n→ フルスタック6年",
      pending: "",
      source: "リクルート初回面談 Q1",
    });
    expect(question?.versions).toEqual([
      {
        lang: "ja",
        note: "現行版（リクルート面談 Q1）",
        script:
          "はじめまして、チャン・チェンイと申します。\nフルスタックエンジニアとして、約6年の経験があります。",
        isCurrent: true,
      },
      {
        lang: "en",
        note: "現行版 v3（Rakuten ISG 練習）",
        script: "Hi, I'm Chang Cheng-Yi. Please call me Parker.",
        isCurrent: true,
      },
      {
        lang: "en",
        note: "v2（已被 v3 取代）",
        script: "Hi, I'm Chang Cheng-Yi.",
        isCurrent: false,
      },
    ]);
  });

  test("ignores frontmatter, leading notes, and makes the first version current", () => {
    const text = [
      "---",
      "title: bank",
      "---",
      "> 這段在第一題之前，不要當成翻譯",
      "# 2 志望動機與求職",
      "## 志望動機を教えてください",
      "> 題目下面的註解",
      "為什麼想來",
      "",
      "- 關鍵字：プロダクト",
      "- 日文話稿：",
      "  - 舊版草稿（還沒練）：",
      "    > 興味があります。",
      "  - 口頭版：",
      "    > 御社のプロダクトを自分で直したいです。",
      "- 英文話稿：（無）",
      "- 待確認：數字還沒核對",
      "- 來源：（無）",
    ].join("\n");
    const [question] = parseInterviewMarkdown("ignored.md", text);
    expect(question?.category).toBe("志望動機與就活");
    expect(question?.textZh).toBe("為什麼想來");
    expect(question?.keywords).toBe("プロダクト");
    expect(question?.pending).toBe("數字還沒核對");
    expect(question?.source).toBe("");
    expect(question?.versions.map((version) => version.isCurrent)).toEqual([true, false]);
    expect(question?.versions[0]?.note).toBe("舊版草稿（還沒練）");
    expect(question?.versions[1]?.script).toBe("御社のプロダクトを自分で直したいです。");
  });

  test("reports a question whose Japanese script is empty", () => {
    const text = [
      "## 志望動機を教えてください",
      "為什麼想加入",
      "",
      "- 關鍵字：（無）",
      "- 日文話稿：（無）",
      "- 英文話稿：（無）",
    ].join("\n");
    const bank = parseInterviewFiles([
      { name: "1 學經歷與求職問答.md", text: `${example}\n${text}` },
    ]);
    expect(bank.categories).toEqual([{ category: "學經歷與就活問答", count: 2 }]);
    expect(bank.missingJapanese).toEqual([
      {
        category: "學經歷與就活問答",
        textJa: "志望動機を教えてください",
        textZh: "為什麼想加入",
      },
    ]);
  });

  test("an H1 category overrides the file name for the questions under it", () => {
    const text = ["# 3 反向提問", "## 何か質問はありますか", "有沒有問題"].join("\n");
    const [question] = parseInterviewMarkdown("1 學經歷與求職問答.md", text);
    expect(question?.category).toBe("反向提問");
    expect(question?.versions).toEqual([]);
  });
});

describe("planImport", () => {
  test("imports once and skips the same file the second time", () => {
    const bank = parseInterviewFiles([{ name: "1 學經歷與求職問答.md", text: example }]);
    const first = planImport([], bank.questions);
    expect(first).toHaveLength(1);
    expect(first[0]?.type).toBe("create");
    if (first[0]?.type !== "create") return;
    expect(first[0].versions.filter((version) => version.isCurrent)).toHaveLength(2);

    const stored: StoredQuestion = {
      id: "q1",
      category: first[0].category,
      textJa: first[0].textJa,
      versions: first[0].versions.map((version, index) => ({
        id: `v${index}`,
        lang: version.lang,
        script: version.script,
        note: version.note,
        isCurrent: version.isCurrent,
      })),
    };
    expect(planImport([stored], bank.questions)).toEqual([]);
  });

  test("adds a new script without replacing the current one already chosen on the site", () => {
    const bank = parseInterviewFiles([{ name: "1 學經歷與求職問答.md", text: example }]);
    const question = bank.questions[0];
    if (!question) throw new Error("missing question");
    const stored: StoredQuestion = {
      id: "q1",
      category: question.category,
      textJa: question.textJa,
      versions: [
        {
          id: "site",
          lang: "ja",
          script: "サイトで直した話です。",
          note: "AI 修正",
          isCurrent: true,
        },
      ],
    };
    const [write] = planImport([stored], [question]);
    expect(write?.type).toBe("add-versions");
    if (write?.type !== "add-versions") return;
    expect(
      write.versions
        .filter((version) => version.lang === "ja")
        .every((version) => version.isCurrent === false),
    ).toBe(true);
    expect(
      write.versions.find(
        (version) => version.lang === "en" && version.note.includes("現行版"),
      )?.isCurrent,
    ).toBe(true);
  });
});
