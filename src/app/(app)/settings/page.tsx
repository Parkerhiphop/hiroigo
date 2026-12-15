import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { DisplayNameForm } from "@/components/auth/display-name-form";
import { PasskeyManager } from "@/components/auth/passkey-manager";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AutoplaySetting } from "@/components/settings/autoplay-toggle";
import { readAutoplayAudio } from "@/lib/settings/app-settings";
import { formatAppDateTime } from "@/lib/time";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "設定" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) redirect("/sign-in");

  const { data: claimsData } = await supabase.auth.getClaims();
  const emailClaim = claimsData?.claims?.email;
  const email = typeof emailClaim === "string" ? emailClaim : null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, last_active_at, settings")
    .eq("id", userId)
    .maybeSingle();

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8">
      <header>
        <h1 className="font-display text-4xl tracking-tight">設定</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {email ?? "已登入"}
          {profile?.last_active_at
            ? ` · 上次登入 ${formatAppDateTime(profile.last_active_at)}`
            : null}
        </p>
      </header>

      {error || !profile ? (
        <p
          className="rounded-xl border border-destructive/30 bg-card px-4 py-3 text-sm"
          role="alert"
        >
          找不到你的個人資料。請登出後再用同一個方式登入一次。
        </p>
      ) : (
        <>
          <DisplayNameForm initialName={profile.display_name} />
          <section aria-labelledby="settings-audio" className="flex flex-col gap-2">
            <h2 id="settings-audio" className="font-medium">
              發音
            </h2>
            <AutoplaySetting initial={readAutoplayAudio(profile.settings)} />
          </section>
        </>
      )}

      <PasskeyManager />
      <Link
        href="/shukatsu/import"
        className="inline-flex h-11 items-center text-sm font-medium underline underline-offset-4"
      >
        匯入就活題庫
      </Link>
      <SignOutButton />
    </div>
  );
}

function SettingsFallback() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-4xl tracking-tight">設定</h1>
      <p className="mt-4 text-sm text-muted-foreground">正在讀取帳號…</p>
    </div>
  );
}
