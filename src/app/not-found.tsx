import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <h1 className="font-display text-4xl tracking-tight">找不到這個頁面</h1>
      <p className="mt-3 text-sm text-muted-foreground">網址可能打錯了。</p>
      <Link
        href="/"
        className="mt-6 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        回首頁
      </Link>
    </main>
  );
}
