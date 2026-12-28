import { isCardId } from "@/lib/cards/id";
import { quotePostgrestValue } from "@/lib/cards/search";

export type TriageCursor = { createdAt: string; id: string };

export function parseTriageCursor(input: {
  createdAt: string | null;
  id: string | null;
}): TriageCursor | null {
  const { createdAt, id } = input;
  if (
    !id ||
    !isCardId(id) ||
    !createdAt ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      createdAt,
    ) ||
    !Number.isFinite(Date.parse(createdAt))
  )
    return null;
  // Keep the original value. Date parsing is only a validity check.
  return { createdAt, id };
}

export function cursorFilter({ createdAt, id }: TriageCursor): string {
  const at = quotePostgrestValue(createdAt);
  return `created_at.lt.${at},and(created_at.eq.${at},id.gt.${id})`;
}
