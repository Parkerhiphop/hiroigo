create table public.import_batch (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null default 'anki' check (source = 'anki'),
  filename text not null,
  status text not null default 'running' check (status in ('running', 'done', 'partial', 'failed')),
  mapping jsonb not null default '{}'::jsonb,
  counts jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (id, user_id)
);

create index import_batch_user_started_idx on public.import_batch (user_id, started_at desc);
alter table public.import_batch enable row level security;
revoke all on table public.import_batch from public, anon, authenticated;
grant select on table public.import_batch to authenticated;
grant select, insert, update, delete on table public.import_batch to service_role;

create policy import_batch_select_own on public.import_batch
  for select to authenticated using (user_id = (select auth.uid()));
