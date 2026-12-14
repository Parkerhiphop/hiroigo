import { CARD_TYPE_LABEL, type CardType } from "@/lib/cards/types";

export function CardTags({ type, lookupCount }: { type: CardType; lookupCount: number }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 text-xs">
      <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
        查 {lookupCount}
      </span>
      <span className="rounded-full border px-2 py-0.5 text-muted-foreground">
        {CARD_TYPE_LABEL[type]}
      </span>
    </div>
  );
}
