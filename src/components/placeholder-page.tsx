export function PlaceholderPage({
  kicker,
  title,
  description,
}: {
  kicker: string;
  title: string;
  description: string;
}) {
  return (
    <section className="mx-auto max-w-xl">
      <p className="text-sm font-medium tracking-wide text-primary">{kicker}</p>
      <h1 className="mt-2 font-display text-4xl tracking-tight text-balance">{title}</h1>
      <p className="mt-4 text-base leading-7 text-muted-foreground">{description}</p>
      <p className="mt-6 rounded-xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
        這個分頁還是空的。功能會在後面的切片接上。
      </p>
    </section>
  );
}
