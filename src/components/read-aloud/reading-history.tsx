"use client";

import { useState, type MouseEvent } from "react";

import { ReadingLengthGuide } from "@/components/read-aloud/reading-length-guide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteReadingSession,
  renameReadingSession,
  updateReadingSession,
  type ReadingSessionView,
} from "@/lib/read-aloud/actions";
import {
  READING_REGENERATE_STATUS,
  regenerateStatusMessage,
  synthesizeChangedSentences,
} from "@/lib/read-aloud/regenerate";
import {
  READING_TITLE_MAX,
  readingPreview,
  sortReadingSessions,
} from "@/lib/read-aloud/session";
import { formatAppDateTime } from "@/lib/time";

export function ReadingHistory({
  sessions,
  onChange,
  onReopen,
  onUpdated,
}: {
  sessions: ReadingSessionView[];
  onChange: (sessions: ReadingSessionView[]) => void;
  onReopen: (session: ReadingSessionView) => void;
  onUpdated: (previous: ReadingSessionView, session: ReadingSessionView) => void;
}) {
  return (
    <section aria-label="朗讀紀錄" className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">朗讀紀錄</h2>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          開始播放之後，這段文字會留在這裡。
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sessions.map((session) => (
            <li key={session.id}>
              <HistoryRow
                session={session}
                sessions={sessions}
                onChange={onChange}
                onReopen={onReopen}
                onUpdated={onUpdated}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HistoryRow({
  session,
  sessions,
  onChange,
  onReopen,
  onUpdated,
}: {
  session: ReadingSessionView;
  sessions: ReadingSessionView[];
  onChange: (sessions: ReadingSessionView[]) => void;
  onReopen: (session: ReadingSessionView) => void;
  onUpdated: (previous: ReadingSessionView, session: ReadingSessionView) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [draft, setDraft] = useState(session.text);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    if (busy) return;
    setExpanded((open) => !open);
  }

  function onCardClick(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("button, input, textarea, a")) return;
    toggle();
  }

  function stopControl(event: { stopPropagation: () => void }) {
    event.stopPropagation();
  }

  function replace(next: ReadingSessionView) {
    onChange(
      sortReadingSessions(sessions.map((item) => (item.id === session.id ? next : item))),
    );
    onUpdated(session, next);
  }

  async function saveTitle() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await renameReadingSession(session.id, title);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    replace({ ...session, title: result.title });
    setRenaming(false);
  }

  function startRename() {
    setTitle(session.title);
    setRenaming(true);
    setEditing(false);
    setConfirming(false);
    setError(null);
  }

  function cancelRename() {
    setTitle(session.title);
    setRenaming(false);
    setError(null);
  }

  function cancelEdit() {
    setDraft(session.text);
    setEditing(false);
    setError(null);
  }

  async function saveEdit() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await updateReadingSession(session.id, draft);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    replace(result.session);
    setEditing(false);
    setExpanded(true);
    setNotice(READING_REGENERATE_STATUS);
    const outcome = await synthesizeChangedSentences(result.session.text);
    setNotice(regenerateStatusMessage(outcome));
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const result = await deleteReadingSession(session.id);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    onChange(sessions.filter((item) => item.id !== session.id));
  }

  return (
    <article
      data-reading-title={session.title}
      className="flex flex-col gap-2 rounded-xl border px-3 py-3"
      onClick={onCardClick}
      aria-busy={busy}
    >
      {renaming ? (
        <div onClick={stopControl} onKeyDown={stopControl}>
          <Input
            autoFocus
            aria-label="朗讀標題"
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void saveTitle();
              }
              if (event.key === "Escape") cancelRename();
            }}
            value={title}
            maxLength={READING_TITLE_MAX}
            disabled={busy}
            className="h-11"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          aria-label={`編輯標題：${session.title}`}
          className="h-auto min-h-11 w-full justify-start px-0 text-left text-base leading-7 break-words whitespace-normal"
          onClick={startRename}
        >
          {session.title}
        </Button>
      )}
      <button
        type="button"
        aria-label={expanded ? "收合話稿" : "展開話稿"}
        aria-expanded={expanded}
        disabled={busy}
        className="flex w-full min-w-0 flex-col items-start gap-1 rounded-lg border-0 bg-transparent p-0 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
      >
        {expanded ? null : (
          <span
            data-reading-preview=""
            lang="ja"
            className="line-clamp-2 w-full text-sm leading-6 text-muted-foreground"
          >
            {readingPreview(session.text)}
          </span>
        )}
        {expanded && !editing ? (
          <span
            data-reading-body=""
            lang="ja"
            className="w-full text-base leading-7 break-words whitespace-pre-wrap"
          >
            {session.text}
          </span>
        ) : null}
      </button>

      {expanded && editing ? (
        <div
          className="flex flex-col gap-2"
          onClick={stopControl}
          onKeyDown={stopControl}
        >
          <Textarea
            aria-label="編輯話稿"
            lang="ja"
            value={draft}
            rows={6}
            disabled={busy}
            className="min-h-40 text-base leading-7 md:text-base"
            onChange={(event) => setDraft(event.target.value)}
          />
          <ReadingLengthGuide value={draft} />
        </div>
      ) : null}

      <p className="text-xs text-muted-foreground">
        上次播放 {formatAppDateTime(session.lastPlayedAt)} · {session.charCount} 字
      </p>

      <div className="flex flex-col gap-2" onClick={stopControl} onKeyDown={stopControl}>
        {notice ? (
          <p role="status" className="text-sm leading-6">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {confirming ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm leading-6">
              確定刪除「{session.title}」？刪除後無法復原。
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  setConfirming(false);
                  setError(null);
                }}
              >
                取消
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="h-11"
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  void remove();
                }}
              >
                刪除
              </Button>
            </div>
          </div>
        ) : renaming ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                cancelRename();
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                void saveTitle();
              }}
            >
              儲存標題
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    cancelEdit();
                  }}
                >
                  取消
                </Button>
                <Button
                  type="button"
                  className="h-11"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    void saveEdit();
                  }}
                >
                  儲存並重新生成語音
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  className="h-11"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    onReopen(session);
                  }}
                >
                  重播
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    startRename();
                  }}
                >
                  重新命名
                </Button>
                {expanded ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    disabled={busy}
                    onClick={(event) => {
                      event.stopPropagation();
                      setDraft(session.text);
                      setEditing(true);
                      setError(null);
                      setNotice(null);
                    }}
                  >
                    編輯
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    setRenaming(false);
                    setTitle(session.title);
                    setConfirming(true);
                    setError(null);
                  }}
                >
                  刪除
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
