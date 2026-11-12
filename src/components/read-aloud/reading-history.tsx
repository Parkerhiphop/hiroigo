"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteReadingSession,
  renameReadingSession,
  type ReadingSessionView,
} from "@/lib/read-aloud/actions";
import { formatAppDateTime } from "@/lib/time";

export function ReadingHistory({
  sessions,
  onChange,
  onReopen,
}: {
  sessions: ReadingSessionView[];
  onChange: (sessions: ReadingSessionView[]) => void;
  onReopen: (text: string) => void;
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
                onChange={onChange}
                sessions={sessions}
                onReopen={onReopen}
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
}: {
  session: ReadingSessionView;
  sessions: ReadingSessionView[];
  onChange: (sessions: ReadingSessionView[]) => void;
  onReopen: (text: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [error, setError] = useState<string | null>(null);

  async function saveTitle() {
    const result = await renameReadingSession(session.id, title);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange(
      sessions.map((item) =>
        item.id === session.id ? { ...item, title: result.title } : item,
      ),
    );
    setRenaming(false);
  }

  async function remove() {
    const result = await deleteReadingSession(session.id);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange(sessions.filter((item) => item.id !== session.id));
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border px-3 py-3">
      {renaming ? (
        <Input
          aria-label="朗讀標題"
          value={title}
          maxLength={80}
          className="h-11"
          onChange={(event) => setTitle(event.target.value)}
        />
      ) : (
        <p className="text-base leading-7">{session.title}</p>
      )}
      <p className="text-xs text-muted-foreground">
        上次播放 {formatAppDateTime(session.lastPlayedAt)} · {session.charCount} 字
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11" onClick={() => onReopen(session.text)}>
          重播
        </Button>
        {renaming ? (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void saveTitle()}
          >
            儲存標題
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              setTitle(session.title);
              setRenaming(true);
            }}
          >
            重新命名
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => void remove()}
        >
          刪除
        </Button>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
