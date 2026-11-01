"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type PasskeyRow = {
  id: string;
  friendlyName: string;
  createdAt: string;
};

export function PasskeyManager() {
  const [passkeys, setPasskeys] = useState<PasskeyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const supported = typeof window !== "undefined" && "PublicKeyCredential" in window;

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error: listError } = await supabase.auth.passkey.list();
    if (listError) {
      setError("讀不到已註冊的 Passkey。");
      setPasskeys([]);
      return;
    }
    setPasskeys(
      data.map((passkey) => ({
        id: passkey.id,
        friendlyName: passkey.friendly_name?.trim() || "未命名的 Passkey",
        createdAt: passkey.created_at,
      })),
    );
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function register() {
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { error: registerError } = await supabase.auth.registerPasskey();
    setPending(false);
    if (registerError) {
      setError(
        registerError.code === "webauthn_credential_exists"
          ? "這個裝置已經註冊過 Passkey。"
          : "Passkey 沒有註冊成功。",
      );
      return;
    }
    await load();
  }

  async function remove(passkeyId: string) {
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase.auth.passkey.delete({ passkeyId });
    setPending(false);
    if (deleteError) {
      setError("Passkey 沒有刪除。");
      return;
    }
    await load();
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-medium">Passkey</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          登入後可以在這裡新增。下次就能用它登入，不用再收信。
        </p>
      </div>
      {passkeys === null ? (
        <p className="text-sm text-muted-foreground">正在讀取 Passkey…</p>
      ) : passkeys.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
          還沒有 Passkey。
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium">{passkey.friendlyName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatWhen(passkey.createdAt)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => remove(passkey.id)}
              >
                移除
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        className="h-11 w-fit"
        disabled={pending || !supported}
        onClick={register}
      >
        {pending ? "請稍候…" : "新增 Passkey"}
      </Button>
      {!supported ? (
        <p className="text-sm text-muted-foreground">這個瀏覽器不支援 Passkey。</p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-Hant", {
    dateStyle: "medium",
    timeZone: "Asia/Taipei",
  }).format(date);
}
