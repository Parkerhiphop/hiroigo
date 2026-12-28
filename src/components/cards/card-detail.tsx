"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import { CardEditForm, ExampleEditForm } from "@/components/cards/card-edit-forms";
import { CardMetaEditor } from "@/components/cards/card-meta-editor";
import { CardTags } from "@/components/cards/card-tags";
import { LevelBadge } from "@/components/cards/level-badge";
import { SpeakButton } from "@/components/tts/speak-button";
import { TtsEngineNotice } from "@/components/tts/engine-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import type { LibraryCardDetail } from "@/lib/cards/library";
import { formatAppDateTime } from "@/lib/time";

type OpenForm =
  { kind: "card" } | { kind: "new-example" } | { kind: "example"; id: string };

function subscribeToConnection(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function CardDetail({
  card,
  backLink,
}: {
  card: LibraryCardDetail;
  backLink: { href: string; label: string };
}) {
  const [form, setForm] = useState<OpenForm | null>(null);
  const online = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );
  const locked = form !== null || !online;
  const close = () => setForm(null);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <Link
        href={backLink.href}
        className={buttonVariants({ variant: "outline", className: "h-11 self-start" })}
      >
        {backLink.label}
      </Link>
      {!online && (
        <p role="status" className="text-sm text-muted-foreground">
          目前離線，連線後才能編輯。
        </p>
      )}
      <header className="flex min-w-0 flex-col gap-3">
        {form?.kind === "card" ? (
          <CardEditForm card={card} online={online} onClose={close} />
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                <h1
                  lang="ja"
                  className="font-display text-4xl tracking-tight wrap-anywhere"
                >
                  {card.front}
                </h1>
                {card.reading && (
                  <p lang="ja" className="text-sm text-muted-foreground wrap-anywhere">
                    {card.reading}
                  </p>
                )}
                <LevelBadge level={card.jlptLevel} />
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={locked}
                onClick={() => setForm({ kind: "card" })}
              >
                編輯
              </Button>
            </div>
            {card.meaningZh && (
              <p className="text-base wrap-anywhere">{card.meaningZh}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <SpeakButton
                label="發音"
                text={card.spoken}
                rate={1}
                audioClipId={card.audioClipId}
              />
              <CardTags type={card.type} lookupCount={card.lookupCount} />
              {card.audioClipId && (
                <span className="text-muted-foreground">Anki 音檔</span>
              )}
            </div>
            <TtsEngineNotice />
            {card.notes && (
              <p className="text-sm whitespace-pre-wrap wrap-anywhere">{card.notes}</p>
            )}
          </>
        )}
      </header>
      <CardMetaEditor cardId={card.id} level={card.jlptLevel} tags={card.tags} />
      <section aria-labelledby="card-examples" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="card-examples" className="font-medium">
            例句
          </h2>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={locked}
            onClick={() => setForm({ kind: "new-example" })}
          >
            ＋ 新增例句
          </Button>
        </div>
        {form?.kind === "new-example" && (
          <ExampleEditForm cardId={card.id} online={online} onClose={close} />
        )}
        {card.contexts.length > 0 ? (
          <ul className="flex min-w-0 flex-col gap-2">
            {card.contexts.map((context) => (
              <li key={context.id} className="min-w-0">
                {form?.kind === "example" && form.id === context.id ? (
                  <ExampleEditForm
                    cardId={card.id}
                    example={context}
                    online={online}
                    onClose={close}
                  />
                ) : (
                  <div className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
                    <p lang="ja" className="whitespace-pre-wrap wrap-anywhere">
                      {context.snippet}
                    </p>
                    {context.translation && (
                      <p className="text-sm whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                        {context.translation}
                      </p>
                    )}
                    {context.note && (
                      <p className="text-xs whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                        {context.note}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <SpeakButton
                        text={context.snippet}
                        rate={1}
                        audioClipId={context.audio_clip_id}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        disabled={locked}
                        onClick={() => setForm({ kind: "example", id: context.id })}
                      >
                        編輯
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          form?.kind !== "new-example" && (
            <p className="text-sm text-muted-foreground">還沒有例句</p>
          )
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
