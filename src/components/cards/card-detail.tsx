import Link from "next/link";

import { CardMetaEditor } from "@/components/cards/card-meta-editor";
import { CardTags } from "@/components/cards/card-tags";
import { LevelBadge } from "@/components/cards/level-badge";
import { SpeakButton } from "@/components/tts/speak-button";
import { TtsEngineNotice } from "@/components/tts/engine-notice";
import { buttonVariants } from "@/components/ui/button";
import type { LibraryCardDetail } from "@/lib/cards/library";
import { formatAppDateTime } from "@/lib/time";

export function CardDetail({
  card,
  backLink,
}: {
  card: LibraryCardDetail;
  backLink: { href: string; label: string };
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <Link
        href={backLink.href}
        className={buttonVariants({ variant: "outline", className: "self-start" })}
      >
        {backLink.label}
      </Link>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <h1 lang="ja" className="font-display text-4xl tracking-tight wrap-anywhere">
              {card.front}
            </h1>
            {card.reading && (
              <p lang="ja" className="text-sm text-muted-foreground wrap-anywhere">
                {card.reading}
              </p>
            )}
            <LevelBadge level={card.jlptLevel} />
          </div>
          <CardTags type={card.type} lookupCount={card.lookupCount} />
        </div>
        {card.meaningZh && <p className="text-base wrap-anywhere">{card.meaningZh}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <SpeakButton
            label="發音"
            text={card.spoken}
            rate={1}
            audioClipId={card.audioClipId}
          />
          {card.audioClipId && <span className="text-muted-foreground">Anki 音檔</span>}
        </div>
        <TtsEngineNotice />
      </header>
      {card.notes && (
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">{card.notes}</p>
      )}
      <CardMetaEditor cardId={card.id} level={card.jlptLevel} tags={card.tags} />
      <section aria-labelledby="card-examples" className="flex flex-col gap-2">
        <h2 id="card-examples" className="font-medium">
          例句
        </h2>
        {card.contexts.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {card.contexts.map((context) => (
              <li
                key={context.id}
                className="flex items-start justify-between gap-2 rounded-xl border bg-card p-3"
              >
                <div className="min-w-0 space-y-1">
                  <p lang="ja" className="whitespace-pre-wrap wrap-anywhere">
                    {context.snippet}
                  </p>
                  {context.translation && (
                    <p className="text-sm text-muted-foreground">{context.translation}</p>
                  )}
                  {context.note && (
                    <p className="text-xs whitespace-pre-wrap text-muted-foreground">
                      {context.note}
                    </p>
                  )}
                </div>
                <SpeakButton
                  text={context.snippet}
                  rate={1}
                  audioClipId={context.audio_clip_id}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">還沒有例句</p>
        )}
      </section>
      <section aria-labelledby="card-review" className="flex flex-col gap-2">
        <h2 id="card-review" className="font-medium">
          複習
        </h2>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <div className="flex gap-1">
            <dt>來源：</dt>
            <dd>{card.sources.map(({ label }) => label).join("、")}</dd>
          </div>
          <div className="flex gap-1">
            <dt>下次複習：</dt>
            <dd>{card.due ? formatAppDateTime(card.due) : "尚未排程"}</dd>
          </div>
          <div>
            <dt className="sr-only">複習次數</dt>
            <dd>已複習 {card.reviewCount} 次</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
