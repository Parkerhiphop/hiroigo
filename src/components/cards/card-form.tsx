"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useActionState } from "react";

import {
  JapaneseVoiceNotice,
  RateControl,
  SpeakButton,
} from "@/components/tts/speak-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitCard, type CardActionState } from "@/lib/cards/actions";
import { formDedupeKey, cardFormSchema } from "@/lib/cards/schema";
import { cardSpokenText } from "@/lib/cards/spoken";
import { CARD_TYPE_LABEL, CARD_TYPES, type CardType } from "@/lib/cards/types";

const initial = {
  lemma: "",
  reading: "",
  pattern: "",
  text: "",
  meaningZh: "",
  notes: "",
  tags: "",
  snippet: "",
  translation: "",
  contextNote: "",
};

export function CardForm() {
  const [formKey, setFormKey] = useState(0);
  const resetForm = useCallback(() => setFormKey((key) => key + 1), []);
  return <CardFormFields key={formKey} onSaved={resetForm} />;
}

function CardFormFields({ onSaved }: { onSaved: () => void }) {
  const [type, setType] = useState<CardType>("vocab");
  const [fields, setFields] = useState(initial);
  const [rate, setRate] = useState(1);
  const shouldReset = useRef(false);
  const [state, action, pending] = useActionState<CardActionState, FormData>(
    async (previous, formData) => {
      // redirect() throws, so a returned state means we stayed on this page.
      shouldReset.current = true;
      try {
        const result = await submitCard(previous, formData);
        shouldReset.current = false;
        return result;
      } catch (error) {
        if (!isNextRedirect(error)) shouldReset.current = false;
        throw error;
      }
    },
    null,
  );

  // Cache Components keeps this route mounted after redirect(). Drop the draft
  // only once the save actually leaves the page, so a half-finished card survives
  // a trip to the library and back.
  useLayoutEffect(() => {
    return () => {
      if (!shouldReset.current) return;
      shouldReset.current = false;
      onSaved();
    };
  }, [onSaved]);

  const spoken = cardSpokenText({ type, ...fields });
  const dedupeKey = useMemo(() => {
    const parsed = cardFormSchema.safeParse({ type, ...fields });
    return parsed.success ? formDedupeKey(parsed.data) : "";
  }, [type, fields]);

  function setField(name: keyof typeof initial, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
  }

  const errors = state?.status === "invalid" ? state.fieldErrors : {};

  return (
    <form
      action={action}
      data-dedupe-key={dedupeKey || undefined}
      className="flex flex-col gap-6"
    >
      <input
        type="hidden"
        name="cardId"
        value={state?.status === "duplicate" ? state.cardId : ""}
      />
      <JapaneseVoiceNotice />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">種類</legend>
        <div className="grid grid-cols-3 gap-2">
          {CARD_TYPES.map((option) => (
            <label
              key={option}
              className={`flex h-11 cursor-pointer items-center justify-center rounded-lg border text-sm ${
                type === option
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card"
              }`}
            >
              <input
                className="sr-only"
                type="radio"
                name="type"
                value={option}
                checked={type === option}
                onChange={() => setType(option)}
              />
              {CARD_TYPE_LABEL[option]}
            </label>
          ))}
        </div>
      </fieldset>

      {type === "vocab" ? (
        <>
          <Field
            id="lemma"
            name="lemma"
            label="字典形"
            value={fields.lemma}
            error={errors.lemma}
            onChange={(value) => setField("lemma", value)}
            required
          />
          <Field
            id="reading"
            name="reading"
            label="讀音"
            value={fields.reading}
            error={errors.reading}
            onChange={(value) => setField("reading", value)}
            required
            autoComplete="off"
          />
        </>
      ) : null}

      {type === "grammar" ? (
        <Field
          id="pattern"
          name="pattern"
          label="句型"
          value={fields.pattern}
          error={errors.pattern}
          onChange={(value) => setField("pattern", value)}
          required
        />
      ) : null}

      {type === "sentence" ? (
        <TextField
          id="text"
          name="text"
          label="句子"
          value={fields.text}
          error={errors.text}
          onChange={(value) => setField("text", value)}
          required
        />
      ) : null}

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Field
            id="meaningZh"
            name="meaningZh"
            label="中文意思"
            value={fields.meaningZh}
            error={errors.meaningZh}
            onChange={(value) => setField("meaningZh", value)}
            required
          />
        </div>
        <SpeakButton text={spoken} rate={rate} />
      </div>
      <RateControl value={rate} onChange={setRate} />

      <TextField
        id="notes"
        name="notes"
        label="筆記"
        value={fields.notes}
        error={errors.notes}
        onChange={(value) => setField("notes", value)}
      />
      <Field
        id="tags"
        name="tags"
        label="標籤"
        value={fields.tags}
        error={errors.tags}
        onChange={(value) => setField("tags", value)}
        placeholder="用逗號分開，例如 N1、面試"
      />

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-4 py-4">
        <div>
          <h2 className="text-sm font-medium">例句</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            選填。如果這張卡片已經收藏，可以只把例句加進去，原本的內容不會被改掉。
          </p>
        </div>
        <TextField
          id="snippet"
          name="snippet"
          label="例句"
          value={fields.snippet}
          error={errors.snippet}
          onChange={(value) => setField("snippet", value)}
        />
        <Field
          id="translation"
          name="translation"
          label="例句翻譯"
          value={fields.translation}
          error={errors.translation}
          onChange={(value) => setField("translation", value)}
        />
        <TextField
          id="contextNote"
          name="contextNote"
          label="例句備註"
          value={fields.contextNote}
          error={errors.contextNote}
          onChange={(value) => setField("contextNote", value)}
        />
      </div>

      {state?.status === "duplicate" ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-card px-4 py-4"
        >
          <p className="font-medium">已收藏</p>
          <p className="text-sm leading-6 text-muted-foreground">
            這張卡片已經在牌組裡。字典形、讀音、句型、句子和中文意思都維持原樣。
          </p>
          <Button
            type="submit"
            name="intent"
            value="add-context"
            className="h-11"
            disabled={pending || fields.snippet.trim().length === 0}
          >
            把這個例句加到已收藏的卡片
          </Button>
          {fields.snippet.trim().length === 0 ? (
            <p className="text-sm text-muted-foreground">
              先寫一句例句，才加得進這張卡片。
            </p>
          ) : null}
        </div>
      ) : null}

      <Button
        type="submit"
        name="intent"
        value="save"
        className="h-11"
        disabled={pending}
      >
        {pending ? "儲存中…" : "儲存"}
      </Button>

      {state?.status === "error" || state?.status === "invalid" ? (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function isNextRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_REDIRECT")
  );
}

function Field({
  id,
  name,
  label,
  value,
  error,
  onChange,
  required,
  placeholder,
  autoComplete,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        value={value}
        required={required}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        className="h-11"
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function TextField({
  id,
  name,
  label,
  value,
  error,
  onChange,
  required,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name={name}
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        rows={3}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
