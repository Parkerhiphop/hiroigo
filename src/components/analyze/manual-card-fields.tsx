"use client";

import { useId, useState, useTransition, type ReactNode } from "react";

import { SpeakButton } from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { translateCardFields } from "@/lib/translate/actions";
import { TRANSLATE_FAILED_MESSAGE } from "@/lib/translate/request";

type FieldName = "lemma" | "reading" | "snippet" | "meaningZh" | "translation";

/**
 * R1.6 manual card fields, rendered inside the caller's <form>. Google
 * Translate fills the Chinese fields; the caller's action saves the card.
 */
export function ManualCardFields({
  heading,
  writing: initialWriting,
  reading,
  onReadingChange,
  meaningPlaceholder,
  fieldErrors,
  pending,
  onCancel,
}: {
  heading: ReactNode;
  writing: string;
  reading: string;
  onReadingChange: (reading: string) => void;
  meaningPlaceholder?: string;
  fieldErrors?: Record<string, string>;
  pending: boolean;
  onCancel?: () => void;
}) {
  const id = useId();
  const [writing, setWriting] = useState(initialWriting);
  const [snippet, setSnippet] = useState("");
  const [meaning, setMeaning] = useState("");
  const [translation, setTranslation] = useState("");
  const [translated, setTranslated] = useState<"ok" | "error" | null>(null);
  const [message, setMessage] = useState(TRANSLATE_FAILED_MESSAGE);
  const [translating, startTranslate] = useTransition();

  function translate() {
    startTranslate(async () => {
      setTranslated(null);
      try {
        const result = await translateCardFields({ word: writing, example: snippet });
        if (result.status !== "ok") {
          setMessage(result.message);
          setTranslated("error");
          return;
        }
        setMeaning(result.meaning);
        if (result.exampleTranslation !== null) setTranslation(result.exampleTranslation);
        setTranslated("ok");
      } catch {
        setMessage(TRANSLATE_FAILED_MESSAGE);
        setTranslated("error");
      }
    });
  }

  const error = (name: FieldName) =>
    fieldErrors?.[name] ? (
      <p className="text-destructive" role="alert">
        {fieldErrors[name]}
      </p>
    ) : null;
  const label = (name: FieldName, text: string) => (
    <Label htmlFor={`${id}-${name}`}>{text}</Label>
  );

  return (
    <div className="grid gap-3 border-t bg-muted/50 px-3 py-3 text-sm">
      <p className="font-medium">{heading}</p>
      <div className="grid gap-1">
        {label("lemma", "寫法")}
        <Input
          id={`${id}-lemma`}
          name="lemma"
          lang="ja"
          value={writing}
          onChange={(event) => setWriting(event.target.value)}
          maxLength={200}
        />
        {error("lemma")}
      </div>
      <div className="grid gap-1">
        {label("reading", "讀音")}
        <div className="flex items-center gap-2">
          <Input
            id={`${id}-reading`}
            name="reading"
            lang="ja"
            value={reading}
            onChange={(event) => onReadingChange(event.target.value)}
            maxLength={200}
            placeholder={reading ? undefined : "平假名"}
          />
          <SpeakButton text={reading.trim() || writing} rate={1} label="發音：單字" />
        </div>
        {error("reading")}
      </div>
      <div className="grid gap-1">
        {label("snippet", "例句（選填）")}
        <div className="flex items-center gap-2">
          <Textarea
            id={`${id}-snippet`}
            name="snippet"
            lang="ja"
            rows={2}
            value={snippet}
            onChange={(event) => setSnippet(event.target.value)}
            maxLength={500}
            placeholder="貼上在哪裡看到這個字"
          />
          <SpeakButton text={snippet} rate={1} label="發音：例句" />
        </div>
        {error("snippet")}
      </div>
      <div className="grid gap-1 justify-items-start">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={translating || pending || !writing.trim()}
          onClick={translate}
        >
          {translating ? "翻譯中…" : "Google 翻譯"}
        </Button>
        {translated === "ok" ? (
          <p role="status" className="text-primary">
            Google 翻譯結果，請確認後再新增
          </p>
        ) : null}
        {translated === "error" ? (
          <p role="alert" className="text-destructive">
            {message}
          </p>
        ) : null}
      </div>
      <div className="grid gap-1 border-t border-dashed pt-3">
        {label("meaningZh", "中文意思")}
        <Input
          id={`${id}-meaningZh`}
          name="meaningZh"
          value={meaning}
          onChange={(event) => setMeaning(event.target.value)}
          maxLength={2000}
          placeholder={meaningPlaceholder}
        />
        {error("meaningZh")}
      </div>
      <div className="grid gap-1">
        {label("translation", "例句中文（選填）")}
        <Input
          id={`${id}-translation`}
          name="translation"
          value={translation}
          onChange={(event) => setTranslation(event.target.value)}
          maxLength={2000}
        />
        {error("translation")}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending || translating}>
          {pending ? "新增中…" : "新增卡片"}
        </Button>
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={pending}
            onClick={onCancel}
          >
            取消
          </Button>
        ) : null}
      </div>
    </div>
  );
}
