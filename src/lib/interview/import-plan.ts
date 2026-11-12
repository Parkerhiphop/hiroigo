import type { ParsedQuestion, ParsedVersion } from "@/lib/interview/parse-markdown";

export type StoredVersion = {
  id: string;
  lang: ParsedVersion["lang"];
  script: string;
  note: string;
  isCurrent: boolean;
};

export type StoredQuestion = {
  id: string;
  category: string;
  textJa: string;
  versions: StoredVersion[];
};

export type VersionInsert = {
  lang: ParsedVersion["lang"];
  script: string;
  keywords: string;
  note: string;
  isCurrent: boolean;
};

export type ImportWrite =
  | {
      type: "create";
      category: string;
      textJa: string;
      textZh: string;
      keywords: string;
      sortOrder: number;
      versions: VersionInsert[];
    }
  | {
      type: "add-versions";
      questionId: string;
      versions: VersionInsert[];
    };

/**
 * Re-import matches questions by category and Japanese text.
 * Versions already stored for that question are skipped.
 * A question that already has a current script keeps it: the database stays
 * the source of truth after the first import.
 */
export function planImport(
  existing: readonly StoredQuestion[],
  incoming: readonly ParsedQuestion[],
): ImportWrite[] {
  const byKey = new Map(
    existing.map((question) => [`${question.category}\0${question.textJa}`, question]),
  );
  const writes: ImportWrite[] = [];
  for (const question of incoming) {
    const stored = byKey.get(`${question.category}\0${question.textJa}`);
    const versions = versionsToInsert(stored?.versions ?? [], question);
    if (!stored) {
      writes.push({
        type: "create",
        category: question.category,
        textJa: question.textJa,
        textZh: question.textZh,
        keywords: question.keywords,
        sortOrder: question.sortOrder,
        versions,
      });
      continue;
    }
    if (versions.length > 0) {
      writes.push({ type: "add-versions", questionId: stored.id, versions });
    }
  }
  return writes;
}

function versionsToInsert(
  existing: readonly StoredVersion[],
  question: ParsedQuestion,
): VersionInsert[] {
  const inserts: VersionInsert[] = [];
  for (const lang of ["ja", "en"] as const) {
    const haveCurrent = existing.some(
      (version) => version.lang === lang && version.isCurrent,
    );
    let claimedCurrent = haveCurrent;
    const fresh = question.versions.filter((version) => {
      if (version.lang !== lang) return false;
      return !existing.some(
        (stored) =>
          stored.lang === lang &&
          stored.script === version.script &&
          stored.note === version.note,
      );
    });
    const ordered = [
      ...fresh.filter((version) => !version.isCurrent),
      ...fresh.filter((version) => version.isCurrent),
    ];
    for (const version of ordered) {
      const isCurrent = !claimedCurrent && version.isCurrent;
      if (isCurrent) claimedCurrent = true;
      inserts.push({
        lang,
        script: version.script,
        keywords: question.keywords,
        note: version.note,
        isCurrent,
      });
    }
  }
  return inserts;
}
