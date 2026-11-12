-- S2.5 reading history. Starting a passage on /read stores one row.
-- Replaying the same text refreshes last_played_at instead of inserting again.
--
-- The cloud project does not auto-expose new tables. anon receives nothing.
-- authenticated receives table DML only; RLS still limits rows to auth.uid().

create table public.reading_session (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  text text not null,
  char_count integer not null,
  created_at timestamptz not null default now(),
  last_played_at timestamptz not null default now(),
  constraint reading_session_title_length check (
    char_length(btrim(title)) between 1 and 80
  ),
  constraint reading_session_text_length check (
    char_length(btrim(text)) between 1 and 20000
  ),
  constraint reading_session_char_count_matches check (
    char_count = char_length(text)
    and char_count between 1 and 20000
  )
);

comment on table public.reading_session is
  'A passage started on /read. Replay uses the stored TTS clips and does not regenerate them.';

comment on column public.reading_session.title is
  'The first non-empty line, truncated. The reader can rename it.';

comment on column public.reading_session.last_played_at is
  'Updated when the same passage is started again. Shown in Asia/Tokyo.';

create index reading_session_user_played_idx
  on public.reading_session (user_id, last_played_at desc);

alter table public.reading_session enable row level security;

revoke all on table public.reading_session from public, anon, authenticated;

grant select, insert, update, delete on table public.reading_session to authenticated;

grant all on table public.reading_session to service_role;

create policy reading_session_select_own
  on public.reading_session
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy reading_session_insert_own
  on public.reading_session
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy reading_session_update_own
  on public.reading_session
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy reading_session_delete_own
  on public.reading_session
  for delete
  to authenticated
  using (user_id = (select auth.uid()));
