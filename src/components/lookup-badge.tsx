import { lookupBadgeLabel } from "@/lib/lookup/rank";

/** The count alone. Explain it once per page with `LookupLegend`, not on the badge. */
export function LookupBadge({ count }: { count: number }) {
  const label = lookupBadgeLabel(count);
  if (!label) return null;
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">
      {label}
    </span>
  );
}

export function LookupLegend() {
  return (
    <p className="text-xs leading-5 text-muted-foreground">
      「查 N」是查過的次數。同一天到期的卡片，查得比較多的排前面。
    </p>
  );
}
