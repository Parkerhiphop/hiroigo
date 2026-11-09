"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recordSignIn } from "@/lib/auth/actions";
import { createClient } from "@/lib/supabase/client";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

const ERROR_COPY: Record<string, string> = {
  auth_callback: "登入連結無效或已過期。請再寄一次。",
  config: "這個環境還沒有設定 Supabase。",
};

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const configured = getPublicSupabaseEnv() !== null;
  const queryError = searchParams.get("error");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState<"email" | "google" | "passkey" | null>(null);
  const [message, setMessage] = useState<string | null>(
    queryError ? (ERROR_COPY[queryError] ?? "登入沒有完成。") : null,
  );
  const [sent, setSent] = useState(false);

  async function onEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured) {
      setMessage(ERROR_COPY.config);
      return;
    }
    setPending("email");
    setSent(false);
    setMessage(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          shouldCreateUser: true,
        },
      });
      if (error) {
        setMessage("登入連結沒有寄出。請確認信箱，或稍後再試。");
        return;
      }
      setSent(true);
    } catch {
      setMessage("登入連結沒有寄出。請確認信箱，或稍後再試。");
    } finally {
      setPending(null);
    }
  }

  async function onGoogle() {
    if (!configured) {
      setMessage(ERROR_COPY.config);
      return;
    }
    setPending("google");
    setMessage(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) {
        setMessage("Google 登入沒有開始。本機需要先在 Supabase 開啟 Google provider。");
      }
    } catch {
      setMessage("Google 登入沒有開始。本機需要先在 Supabase 開啟 Google provider。");
    } finally {
      setPending(null);
    }
  }

  async function onPasskey() {
    if (!configured) {
      setMessage(ERROR_COPY.config);
      return;
    }
    if (!window.PublicKeyCredential) {
      setMessage("這個瀏覽器不支援 Passkey。");
      return;
    }
    setPending("passkey");
    setMessage(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) {
        setMessage(passkeyErrorCopy(error.message, error.code));
        return;
      }
      await recordSignIn();
      router.replace("/");
      router.refresh();
    } catch {
      setMessage("Passkey 沒有完成。可以改用 Email 或 Google。");
    } finally {
      setPending(null);
    }
  }

  useEffect(() => {
    if (!sent || !configured) return;
    let stopped = false;
    const supabase = createClient();

    async function followSignedInTab() {
      if (stopped) return;
      const { data } = await supabase.auth.getSession();
      if (stopped || !data.session) return;
      stopped = true;
      try {
        await recordSignIn();
      } catch {
        // The tab that opened the link already stamped last_active_at.
      }
      router.replace("/");
      router.refresh();
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) void followSignedInTab();
    });
    const timer = window.setInterval(() => void followSignedInTab(), 1500);
    const onVisible = () => {
      if (document.visibilityState === "visible") void followSignedInTab();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      authListener.subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [configured, router, sent]);

  return (
    <div className="flex flex-col gap-6">
      <form className="flex flex-col gap-3" onSubmit={onEmail}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">電子郵件</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="h-11"
          />
        </div>
        <Button type="submit" className="h-11" disabled={pending !== null}>
          {pending === "email" ? "寄送中…" : "寄送登入連結"}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        或
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending !== null}
          onClick={onGoogle}
        >
          {pending === "google" ? "前往 Google…" : "使用 Google 繼續"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending !== null}
          onClick={onPasskey}
        >
          {pending === "passkey" ? "等待 Passkey…" : "使用 Passkey 登入"}
        </Button>
      </div>

      {sent ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm leading-6" role="status">
          登入連結已寄出。請到信箱開啟。在同一個瀏覽器的另一個分頁完成登入後，這個分頁會自動回到首頁。換一台裝置或另一個瀏覽器時，這裡不會知道，請回到這個分頁重新整理。
        </p>
      ) : null}
      {message ? (
        <p className="text-sm leading-6 text-destructive" role="alert">
          {message}
        </p>
      ) : null}
      {process.env.NODE_ENV === "development" ? (
        <p className="text-sm leading-6 text-muted-foreground">
          本機信箱：{" "}
          <a className="underline underline-offset-4" href="http://127.0.0.1:54324">
            http://127.0.0.1:54324
          </a>
          。Passkey 請用 localhost，不要用 127.0.0.1。
        </p>
      ) : null}
    </div>
  );
}

function passkeyErrorCopy(message: string, code: string | undefined): string {
  if (code === "passkey_disabled") {
    return "這個 Supabase 專案還沒有開啟 Passkey。";
  }
  if (/abort|cancel|not allowed/i.test(message)) {
    return "已取消 Passkey。";
  }
  return "Passkey 沒有完成。可以改用 Email 或 Google。";
}
