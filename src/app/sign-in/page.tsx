import type { Metadata } from "next";
import { Suspense } from "react";

import { SignInForm } from "@/components/auth/sign-in-form";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "登入" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <Wordmark />
      <h1 className="mt-8 font-display text-4xl tracking-tight">登入</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        用 Passkey、Google 或 Email 魔法連結。沒有密碼。
      </p>
      <div className="mt-8">
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">載入登入表單…</p>}
        >
          <SignInForm />
        </Suspense>
      </div>
    </main>
  );
}
