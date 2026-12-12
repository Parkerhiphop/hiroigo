create table public.import_error (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  batch_id uuid not null,
  anki_note_id bigint not null,
  reason text not null,
  detail text,
  foreign key (batch_id, user_id) references public.import_batch (id, user_id) on delete cascade,
  unique (batch_id, anki_note_id, reason)
);

create index import_error_user_batch_idx on public.import_error (user_id, batch_id);
alter table public.import_error enable row level security;
revoke all on table public.import_error from public, anon, authenticated;
grant select on table public.import_error to authenticated;
grant select, insert, update, delete on table public.import_error to service_role;

create policy import_error_select_own on public.import_error
  for select to authenticated using (user_id = (select auth.uid()));
