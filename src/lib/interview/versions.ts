import type { AnswerLang } from "@/lib/interview/parse-markdown";

export type VersionSnapshot = {
  id: string;
  lang: AnswerLang;
  isCurrent: boolean;
};

/** A new save becomes the only current version for its language. */
export function withNewCurrent<T extends VersionSnapshot>(
  versions: readonly T[],
  created: T,
): T[] {
  return [
    ...versions.map((version) =>
      version.lang === created.lang ? { ...version, isCurrent: false } : version,
    ),
    { ...created, isCurrent: true },
  ];
}

/** Restoring an older row makes it current and leaves other languages alone. */
export function withRestored<T extends VersionSnapshot>(
  versions: readonly T[],
  id: string,
): T[] {
  const target = versions.find((version) => version.id === id);
  if (!target) return [...versions];
  return versions.map((version) =>
    version.lang === target.lang ? { ...version, isCurrent: version.id === id } : version,
  );
}

export function currentVersion<T extends VersionSnapshot>(
  versions: readonly T[],
  lang: AnswerLang,
): T | null {
  return versions.find((version) => version.lang === lang && version.isCurrent) ?? null;
}
