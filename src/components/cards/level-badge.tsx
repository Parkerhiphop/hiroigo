import type { JlptLevel } from "@/lib/cards/tags";

export function LevelBadge({ level }: { level: JlptLevel | null }) {
  if (!level) return null;
  return (
    <span
      className="rounded bg-foreground px-1.5 py-0.5 text-xs font-semibold text-background"
      title="JLPT 等級（僅供參考）"
    >
      N{level}
    </span>
  );
}

export function TagChips({ tags, max = 3 }: { tags: readonly string[]; max?: number }) {
  if (tags.length === 0) return null;
  const shown = tags.slice(0, max);
  return (
    <ul className="flex flex-wrap gap-1" aria-label="標籤">
      {shown.map((tag) => (
        <li
          key={tag}
          className="rounded-full border border-dashed px-2 py-0.5 text-xs wrap-anywhere"
        >
          {tag}
        </li>
      ))}
      {tags.length > max && (
        <li className="px-1 py-0.5 text-xs text-muted-foreground">
          +{tags.length - max}
        </li>
      )}
    </ul>
  );
}
