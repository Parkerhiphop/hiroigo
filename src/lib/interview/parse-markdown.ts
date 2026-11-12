import { categoryFromFileName, categoryFromLabel } from "@/lib/interview/category";

export type AnswerLang = "ja" | "en";

export type ParsedVersion = {
  lang: AnswerLang;
  script: string;
  note: string;
  isCurrent: boolean;
};

export type ParsedQuestion = {
  category: string;
  textJa: string;
  textZh: string;
  keywords: string;
  sortOrder: number;
  pending: string;
  source: string;
  versions: ParsedVersion[];
};

export type ParsedBank = {
  questions: ParsedQuestion[];
  categories: { category: string; count: number }[];
  missingJapanese: { category: string; textJa: string; textZh: string }[];
  emptyFiles: string[];
};

const EMPTY = "（無）";

type SectionName = "keywords" | "ja" | "en" | "pending" | "source" | "ignore";

type DraftVersion = {
  lang: AnswerLang;
  note: string;
  lines: string[];
};

type QuestionDraft = {
  category: string;
  textJa: string;
  textZh: string;
  sortOrder: number;
  phase: "translation" | "body";
  section: SectionName;
  keywords: string[];
  inlineKeywords: string;
  pending: string[];
  inlinePending: string;
  source: string[];
  inlineSource: string;
  versions: DraftVersion[];
};

export function renderWikilinks(text: string): string {
  return text.replace(/\[\[([^[\]]+)\]\]/g, (_full, inner: string) => {
    const pipe = inner.indexOf("|");
    const shown = pipe >= 0 ? inner.slice(pipe + 1) : inner;
    return shown.trim();
  });
}

export function parseInterviewFiles(
  files: readonly { name: string; text: string }[],
): ParsedBank {
  const questions: ParsedQuestion[] = [];
  const emptyFiles: string[] = [];
  let order = 0;
  for (const file of files) {
    const parsed = parseInterviewMarkdown(file.name, file.text);
    if (parsed.length === 0) emptyFiles.push(file.name);
    for (const question of parsed) {
      questions.push({ ...question, sortOrder: order });
      order += 1;
    }
  }
  const merged = mergeQuestions(questions);
  return {
    questions: merged,
    categories: countCategories(merged),
    missingJapanese: merged
      .filter((question) => !question.versions.some((version) => version.lang === "ja"))
      .map((question) => ({
        category: question.category,
        textJa: question.textJa,
        textZh: question.textZh,
      })),
    emptyFiles,
  };
}

export function parseInterviewMarkdown(fileName: string, text: string): ParsedQuestion[] {
  const lines = stripFrontmatter(text).replace(/\r\n/g, "\n").split("\n");
  let category = categoryFromFileName(fileName);
  const drafts: QuestionDraft[] = [];
  let current: QuestionDraft | null = null;
  let sortOrder = 0;

  const flush = () => {
    if (!current) return;
    drafts.push(current);
    current = null;
  };

  for (const line of lines) {
    const { indent, rest } = splitIndent(line);
    if (!rest.trim() && indent === 0 && !current) continue;
    if (indent === 0 && /^#\s+/.test(rest) && !rest.startsWith("##")) {
      flush();
      category = categoryFromLabel(rest.replace(/^#\s+/, ""));
      continue;
    }
    if (indent === 0 && rest.startsWith("## ")) {
      flush();
      const title = renderWikilinks(rest.slice(3).trim());
      if (!title) continue;
      current = emptyDraft(category, title, sortOrder);
      sortOrder += 1;
      continue;
    }
    if (!current || !rest.trim()) continue;
    if (current.phase === "translation") {
      if (isTopLevelBullet(indent, rest)) {
        current.phase = "body";
        applyLine(current, indent, rest);
      } else if (!isTodo(rest) && !rest.startsWith(">")) {
        current.textZh = cleanInline(rest);
        current.phase = "body";
      }
      continue;
    }
    applyLine(current, indent, rest);
  }
  flush();
  return drafts.map(finishDraft);
}

function emptyDraft(category: string, textJa: string, sortOrder: number): QuestionDraft {
  return {
    category,
    textJa,
    textZh: "",
    sortOrder,
    phase: "translation",
    section: "ignore",
    keywords: [],
    inlineKeywords: "",
    pending: [],
    inlinePending: "",
    source: [],
    inlineSource: "",
    versions: [],
  };
}

function applyLine(draft: QuestionDraft, indent: number, rest: string) {
  if (isTodo(rest)) return;
  if (indent === 0 && rest.startsWith("- ")) {
    const header = sectionHeader(rest.slice(2).trim());
    draft.section = header?.name ?? "ignore";
    if (!header) return;
    const inline = cleanInline(header.inline);
    if (header.name === "keywords") draft.inlineKeywords = inline;
    if (header.name === "pending") draft.inlinePending = inline;
    if (header.name === "source") draft.inlineSource = inline;
    if ((header.name === "ja" || header.name === "en") && inline) {
      draft.versions.push({ lang: header.name, note: "", lines: [inline] });
    }
    return;
  }

  if (draft.section === "keywords" && rest.startsWith("- ")) {
    const item = cleanInline(rest.slice(2));
    if (item) draft.keywords.push(item);
    return;
  }
  if (draft.section === "pending") {
    const item = bulletOrText(rest);
    if (item) draft.pending.push(item);
    return;
  }
  if (draft.section === "source") {
    const item = bulletOrText(rest);
    if (item) draft.source.push(item);
    return;
  }
  if (draft.section !== "ja" && draft.section !== "en") return;
  const lang = draft.section;

  if (rest.startsWith("- ")) {
    const body = rest.slice(2).trim();
    const labelled = versionLabel(body);
    if (labelled) {
      draft.versions.push({
        lang,
        note: labelled.note,
        lines: labelled.inline ? [labelled.inline] : [],
      });
      return;
    }
    const plain = cleanInline(body);
    if (plain) draft.versions.push({ lang, note: "", lines: [plain] });
    return;
  }

  const quoted = blockquote(rest);
  if (quoted === null) return;
  const version = draft.versions.at(-1);
  if (!version || version.lang !== lang) {
    draft.versions.push({ lang, note: "", lines: [quoted] });
    return;
  }
  version.lines.push(quoted);
}

function finishDraft(draft: QuestionDraft): ParsedQuestion {
  return {
    category: draft.category,
    textJa: draft.textJa,
    textZh: draft.textZh,
    keywords: joinLines(draft.keywords, draft.inlineKeywords),
    sortOrder: draft.sortOrder,
    pending: joinLines(draft.pending, draft.inlinePending),
    source: joinLines(draft.source, draft.inlineSource),
    versions: assignCurrent(
      draft.versions.flatMap((version) => {
        const script = version.lines
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && line !== EMPTY)
          .join("\n")
          .trim();
        if (!script) return [];
        return [{ lang: version.lang, script, note: version.note, isCurrent: false }];
      }),
    ),
  };
}

export function assignCurrent(versions: ParsedVersion[]): ParsedVersion[] {
  const next = versions.map((version) => ({ ...version, isCurrent: false }));
  for (const lang of ["ja", "en"] as const) {
    const group = next.filter((version) => version.lang === lang);
    const labelled = group.find((version) => version.note.includes("現行版"));
    const chosen = labelled ?? group[0];
    if (chosen) chosen.isCurrent = true;
  }
  return next;
}

function joinLines(items: string[], inline: string): string {
  const lines = items.map((item) => item.trim()).filter((item) => item.length > 0);
  if (lines.length > 0) return lines.join("\n");
  return inline;
}

function sectionHeader(text: string): { name: SectionName; inline: string } | null {
  const match = /^([^：:]+)[：:]\s*(.*)$/.exec(text);
  if (!match) return null;
  const label = match[1]?.trim() ?? "";
  const inline = match[2] ?? "";
  if (label === "關鍵字") return { name: "keywords", inline };
  if (label === "日文話稿") return { name: "ja", inline };
  if (label === "英文話稿") return { name: "en", inline };
  if (label === "待確認") return { name: "pending", inline };
  if (label === "來源") return { name: "source", inline };
  return { name: "ignore", inline };
}

function versionLabel(text: string): { note: string; inline: string } | null {
  const match = /^(.*?)[：:]\s*(.*)$/.exec(text);
  if (!match) return null;
  const note = match[1]?.trim() ?? "";
  if (!note) return null;
  return { note, inline: cleanInline(match[2] ?? "") };
}

function blockquote(rest: string): string | null {
  const match = /^>\s?(.*)$/.exec(rest);
  if (!match) return null;
  return renderWikilinks(match[1] ?? "");
}

function bulletOrText(rest: string): string {
  const body = rest.startsWith("- ") ? rest.slice(2) : rest.replace(/^>\s?/, "");
  return cleanInline(body);
}

function cleanInline(text: string): string {
  const rendered = renderWikilinks(text).trim();
  return rendered === EMPTY ? "" : rendered;
}

function isTodo(rest: string): boolean {
  return /^- \[[ xX]\](\s|$)/.test(rest.trim());
}

function isTopLevelBullet(indent: number, rest: string): boolean {
  return indent === 0 && rest.startsWith("- ");
}

function splitIndent(line: string): { indent: number; rest: string } {
  const tabCount = /^\t*/.exec(line)?.[0].length ?? 0;
  if (tabCount > 0) return { indent: tabCount, rest: line.slice(tabCount) };
  const spaces = /^ */.exec(line)?.[0].length ?? 0;
  return { indent: Math.floor(spaces / 2), rest: line.slice(spaces) };
}

function stripFrontmatter(text: string): string {
  const normalized = text.replace(/^\uFEFF/, "");
  if (!normalized.startsWith("---")) return normalized;
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return normalized;
  const after = normalized.indexOf("\n", end + 1);
  return after < 0 ? "" : normalized.slice(after + 1);
}

function mergeQuestions(questions: ParsedQuestion[]): ParsedQuestion[] {
  const map = new Map<string, ParsedQuestion>();
  for (const question of questions) {
    const key = `${question.category}\0${question.textJa}`;
    const previous = map.get(key);
    if (!previous) {
      map.set(key, question);
      continue;
    }
    map.set(key, {
      ...previous,
      textZh: question.textZh || previous.textZh,
      keywords: question.keywords || previous.keywords,
      pending: question.pending || previous.pending,
      source: question.source || previous.source,
      versions: assignCurrent(
        dedupeVersions([...previous.versions, ...question.versions]),
      ),
    });
  }
  return [...map.values()];
}

function dedupeVersions(versions: ParsedVersion[]): ParsedVersion[] {
  const seen = new Set<string>();
  const kept: ParsedVersion[] = [];
  for (const version of versions) {
    const key = `${version.lang}\0${version.script}\0${version.note}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ ...version, isCurrent: false });
  }
  return kept;
}

function countCategories(
  questions: ParsedQuestion[],
): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const question of questions) {
    counts.set(question.category, (counts.get(question.category) ?? 0) + 1);
  }
  return [...counts.entries()].map(([category, count]) => ({ category, count }));
}
