/** Where a sentence row came from. 「卡片」 is already saved. 「AI」 is this call. */
export function SourceBadge({ source }: { source: "card" | "ai" }) {
  const label = source === "card" ? "卡片" : "AI";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs ${
        source === "card" ? "bg-emerald-100 text-emerald-950" : "bg-muted text-foreground"
      }`}
    >
      {label}
    </span>
  );
}
