import type { Metadata } from "next";
import Link from "next/link";

import { CardForm } from "@/components/cards/card-form";

export const metadata: Metadata = { title: "新增卡片" };

export default function NewCardPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <header>
        <p className="text-sm text-muted-foreground">
          <Link href="/cards" className="underline underline-offset-4">
            返回卡片
          </Link>
        </p>
        <h1 className="mt-2 font-display text-4xl tracking-tight">新增卡片</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          單字用字典形加讀音辨識，句型只做符號整理，句子則看整理後的原文。
        </p>
      </header>
      <CardForm />
    </div>
  );
}
