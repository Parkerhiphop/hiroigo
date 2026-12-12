"use client";

import { useState } from "react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { LookupBadge, LookupLegend } from "@/components/lookup-badge";
import { TtsEngineNotice } from "@/components/tts/engine-notice";
import {
  JapaneseVoiceNotice,
  JapaneseVoiceSelect,
  RateControl,
  RegenerateButton,
  SpeakButton,
} from "@/components/tts/speak-button";
import { cardSpokenText } from "@/lib/cards/spoken";
import { CARD_TYPE_LABEL, type CardType } from "@/lib/cards/types";
import type { LibraryCard } from "@/lib/cards/library";

const FILTERS: { href: string; label: string; type: CardType | null }[] = [
  { href: "/cards", label: "全部", type: null },
  { href: "/cards?type=vocab", label: "單字", type: "vocab" },
  { href: "/cards?type=grammar", label: "文法", type: "grammar" },
  { href: "/cards?type=sentence", label: "句子", type: "sentence" },
];

export function CardLibrary({
  cards,
  activeType,
  error,
}: {
  cards: LibraryCard[];
  activeType: CardType | null;
  error: string | null;
}) {
  const [rate, setRate] = useState(1);
  const [voiceURI, setVoiceURI] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl tracking-tight">卡片</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {cards.length === 0 ? "還沒有卡片" : `${cards.length} 張，新的在前面`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/cards/imports"
            className={buttonVariants({ variant: "outline", className: "h-11" })}
          >
            匯入紀錄
          </Link>
          <Link
            href="/cards/new"
            className="inline-flex h-11 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            新增卡片
          </Link>
        </div>
      </header>

      <nav aria-label="卡片種類" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const active = filter.type === activeType;
          return (
            <Link
              key={filter.label}
              href={filter.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col gap-3">
        <RateControl value={rate} onChange={setRate} />
        <p className="text-xs text-muted-foreground">
          語速只改變播放速度，不會重新產生 AI 語音。
        </p>
        <JapaneseVoiceSelect value={voiceURI} onChange={setVoiceURI} />
        <JapaneseVoiceNotice />
        <TtsEngineNotice />
      </div>

      {cards.some((card) => card.lookupCount > 0) ? <LookupLegend /> : null}

      {error ? (
        <p
          className="rounded-xl border border-destructive/30 bg-card px-4 py-3 text-sm"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {cards.length === 0 && !error ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          把遇到的單字、句型或句子加進來。同一張卡片不會存兩次。
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {cards.map((card) => (
            <li key={card.id}>
              <CardRow card={card} rate={rate} voiceURI={voiceURI} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardRow({
  card,
  rate,
  voiceURI,
}: {
  card: LibraryCard;
  rate: number;
  voiceURI: string;
}) {
  const spoken = cardSpokenText(card);
  return (
    <article className="rounded-2xl border border-border bg-card px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-primary">{CARD_TYPE_LABEL[card.type]}</p>
          <div className="mt-1 flex items-center gap-2">
            <h2 className="text-2xl leading-snug tracking-tight break-words">
              {headline(card)}
            </h2>
            <LookupBadge count={card.lookupCount} />
          </div>
          {card.type === "vocab" && card.reading ? (
            <p className="mt-1 text-sm text-muted-foreground">{card.reading}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <SpeakButton
            text={spoken}
            rate={rate}
            voiceURI={voiceURI || undefined}
            audioClipId={card.audioClipId}
          />
          {!card.audioClipId && <RegenerateButton text={spoken} rate={rate} />}
        </div>
      </div>
      {card.meaningZh ? <p className="mt-3 text-sm leading-6">{card.meaningZh}</p> : null}
      {card.notes && (
        <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">{card.notes}</p>
      )}
      {card.tags.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {card.tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            >
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
      {card.contexts.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {card.contexts.map((context) => (
            <li
              key={context.id}
              className="rounded-xl bg-muted px-3 py-2 text-sm leading-6"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 whitespace-pre-wrap break-words">
                  {context.snippet}
                </p>
                {context.audioClipId && (
                  <SpeakButton
                    text={context.snippet}
                    rate={rate}
                    voiceURI={voiceURI || undefined}
                    audioClipId={context.audioClipId}
                  />
                )}
              </div>
              {context.translation ? (
                <p className="text-muted-foreground">{context.translation}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function headline(card: LibraryCard): string {
  if (card.type === "vocab") return card.lemma ?? "";
  if (card.type === "grammar") return card.pattern ?? "";
  return card.text ?? "";
}
