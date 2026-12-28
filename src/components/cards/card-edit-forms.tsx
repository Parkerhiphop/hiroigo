"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";

import { SpeakButton } from "@/components/tts/speak-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteExample,
  saveExample,
  updateCard,
  type EditResult,
} from "@/lib/cards/edit-actions";
import type { LibraryCardDetail, LibraryContext } from "@/lib/cards/library";
import { translateSentence } from "@/lib/translate/actions";

const formStyle = "flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-3";
const fieldsStyle = "flex min-w-0 flex-col gap-3";
const buttonsStyle = "flex flex-wrap items-center gap-2";

function EditField({
  name,
  label,
  initial,
  value,
  onChange,
  multiline,
  japanese,
  required,
  error,
}: {
  name: string;
  label: string;
  initial?: string;
  value?: string;
  onChange?: (value: string) => void;
  multiline?: boolean;
  japanese?: boolean;
  required?: boolean;
  error?: string;
}) {
  const id = useId();
  const props = {
    id,
    name,
    value,
    defaultValue: initial,
    required,
    lang: japanese ? "ja" : undefined,
    onChange:
      onChange &&
      ((event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        onChange(event.target.value)),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea rows={2} {...props} />
      ) : (
        <Input className="h-11" {...props} />
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function useEditMutation(onClose: () => void) {
  const router = useRouter();
  const [result, setResult] = useState<EditResult | null>(null);
  const [pending, startTransition] = useTransition();

  function mutate(action: () => Promise<EditResult>, fallback: string) {
    setResult(null);
    startTransition(async () => {
      try {
        const next = await action();
        if (next.status === "ok") {
          onClose();
          router.refresh();
        } else {
          setResult(next);
        }
      } catch {
        setResult({ status: "error", message: fallback });
      }
    });
  }

  return {
    result,
    pending,
    mutate,
    fieldErrors: result?.status === "invalid" ? result.fieldErrors : {},
  };
}

export function CardEditForm({
  card,
  online,
  onClose,
}: {
  card: LibraryCardDetail;
  online: boolean;
  onClose: () => void;
}) {
  const { result, pending, mutate, fieldErrors } = useEditMutation(onClose);
  const front = {
    vocab: { name: "lemma", label: "寫法" },
    grammar: { name: "pattern", label: "句型" },
    sentence: { name: "text", label: "句子" },
  }[card.type];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || pending) return;
    const formData = new FormData(event.currentTarget);
    mutate(
      () => updateCard(card.id, formData),
      "卡片沒有存成功。內容還在，可以再試一次。",
    );
  }

  return (
    <form aria-label="編輯卡片" className={formStyle} onSubmit={submit} noValidate>
      <h2 className="font-medium">編輯卡片</h2>
      <fieldset className={fieldsStyle} disabled={pending}>
        <EditField
          {...front}
          initial={card.front}
          japanese
          required
          multiline={card.type === "sentence"}
          error={fieldErrors[front.name]}
        />
        {card.type === "vocab" && (
          <EditField
            name="reading"
            label="讀音"
            initial={card.reading ?? ""}
            japanese
            required
            error={fieldErrors.reading}
          />
        )}
        <EditField
          name="meaningZh"
          label="中文意思"
          initial={card.meaningZh ?? ""}
          required={Boolean(card.meaningZh?.trim())}
          error={fieldErrors.meaningZh}
        />
        <EditField
          name="notes"
          label="備註"
          initial={card.notes ?? ""}
          multiline
          error={fieldErrors.notes}
        />
        {result?.status === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {result.message}
          </p>
        )}
        {result?.status === "duplicate" && (
          <p
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-destructive"
          >
            已經有這張卡。
            <Link
              href={`/cards/${result.cardId}`}
              className={buttonVariants({ variant: "link", className: "h-11" })}
            >
              查看
            </Link>
          </p>
        )}
        <div className={buttonsStyle}>
          <Button type="submit" className="h-11" disabled={!online || pending}>
            儲存
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={onClose}>
            取消
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function ExampleEditForm({
  cardId,
  example,
  online,
  onClose,
}: {
  cardId: string;
  example?: LibraryContext;
  online: boolean;
  onClose: () => void;
}) {
  const { result, pending, mutate, fieldErrors } = useEditMutation(onClose);
  const [snippet, setSnippet] = useState(example?.snippet ?? "");
  const [translation, setTranslation] = useState(example?.translation ?? "");
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [translating, startTranslation] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const title = example ? "編輯例句" : "新增例句";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || pending || translating || confirming) return;
    const formData = new FormData(event.currentTarget);
    mutate(
      () => saveExample(cardId, example?.id ?? null, formData),
      "例句沒有存成功。內容還在，可以再試一次。",
    );
  }

  function translate() {
    setTranslationError(null);
    startTranslation(async () => {
      try {
        const result = await translateSentence(snippet);
        if (result.status === "ok") setTranslation(result.translationZh);
        else setTranslationError(result.message);
      } catch {
        setTranslationError("翻譯失敗。");
      }
    });
  }

  return (
    <form aria-label={title} className={formStyle} onSubmit={submit} noValidate>
      <h3 className="font-medium">{title}</h3>
      <fieldset className={fieldsStyle} disabled={pending || translating}>
        <EditField
          name="snippet"
          label="例句"
          value={snippet}
          onChange={setSnippet}
          multiline
          japanese
          required
          error={fieldErrors.snippet}
        />
        <div className={buttonsStyle}>
          <SpeakButton
            label="發音"
            text={snippet}
            rate={1}
            audioClipId={
              snippet.trim() === example?.snippet ? example.audio_clip_id : null
            }
          />
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={!online || !snippet.trim() || translating || confirming}
            onClick={translate}
          >
            Google 翻譯
          </Button>
        </div>
        {translationError && (
          <p role="alert" className="text-sm text-destructive">
            {translationError}
          </p>
        )}
        <EditField
          name="translation"
          label="例句中文（選填）"
          value={translation}
          onChange={setTranslation}
          error={fieldErrors.translation}
        />
        <EditField
          name="contextNote"
          label="備註（選填）"
          initial={example?.note ?? ""}
          error={fieldErrors.contextNote}
        />
        {result?.status === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {result.message}
          </p>
        )}
        {example && confirming ? (
          <>
            <p className="text-sm">要刪除這句例句嗎？刪掉就不能復原。</p>
            <div className={buttonsStyle}>
              <Button
                type="button"
                variant="destructive"
                className="h-11"
                disabled={!online || pending}
                onClick={() =>
                  mutate(() => deleteExample(cardId, example.id), "例句沒有刪除成功。")
                }
              >
                確定刪除
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => setConfirming(false)}
              >
                不刪
              </Button>
            </div>
          </>
        ) : (
          <div className={buttonsStyle}>
            <Button
              type="submit"
              className="h-11"
              disabled={!online || pending || translating}
            >
              儲存
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={onClose}>
              取消
            </Button>
            {example && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={!online || pending || translating}
                onClick={() => setConfirming(true)}
              >
                刪除
              </Button>
            )}
          </div>
        )}
      </fieldset>
    </form>
  );
}
