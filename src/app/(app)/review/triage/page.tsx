import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  cardSearchHref,
  parseCardSearch,
  type CardSearchParams,
} from "@/lib/cards/search";

type Props = { searchParams: Promise<CardSearchParams> };

export default function TriagePage(props: Props) {
  return (
    <Suspense>
      <TriageRedirect {...props} />
    </Suspense>
  );
}

async function TriageRedirect({ searchParams }: Props) {
  const { level, tag, type } = await searchParams;
  return redirect(cardSearchHref(parseCardSearch({ level, tag, type, mode: "triage" })));
}
