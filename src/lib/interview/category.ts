const LEADING_NUMBER = /^\d+\s*[.、．。)）-]?\s*/;

/** Display label for a heading or a file name. Leading numbers are dropped. */
export function categoryFromLabel(raw: string): string {
  const stripped = raw.trim().replace(LEADING_NUMBER, "").trim();
  const named = stripped.replaceAll("求職", "就活");
  return named.length > 0 ? named : "未分類";
}

export function categoryFromFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? name;
  const withoutExt = base.replace(/\.(md|markdown)$/i, "");
  return categoryFromLabel(withoutExt);
}
