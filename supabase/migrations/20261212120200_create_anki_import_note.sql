create table public.anki_import_note (
  user_id uuid not null references auth.users (id) on delete cascade,
  anki_guid text not null,
  anki_note_id bigint not null,
  card_id uuid,
  batch_id uuid not null,
  primary key (user_id, anki_guid),
  foreign key (card_id, user_id) references public.card (id, user_id) on delete set null (card_id),
  foreign key (batch_id, user_id) references public.import_batch (id, user_id) on delete cascade
);

create index anki_import_note_card_idx on public.anki_import_note (card_id, user_id);
create index anki_import_note_batch_idx on public.anki_import_note (batch_id, user_id);
alter table public.anki_import_note enable row level security;
revoke all on table public.anki_import_note from public, anon, authenticated;
grant select on table public.anki_import_note to authenticated;
grant select, insert, update, delete on table public.anki_import_note to service_role;

create policy anki_import_note_select_own on public.anki_import_note
  for select to authenticated using (user_id = (select auth.uid()));
