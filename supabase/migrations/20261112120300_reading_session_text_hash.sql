-- Passages are unique per user by the hash of the normalized text.
-- Replay and edit both look up this hash. The trigger fills it, including
-- rows that already existed: CRLF becomes LF, then SHA-256 of that text.
-- The app trims before it writes, and those stored rows have no surrounding
-- whitespace, so the trigger hash matches `readingTextHash`.
--
-- If two rows already share a hash, keep the most recently played one
-- (`last_played_at desc`, then `created_at desc`, then `id desc`) and delete
-- the rest before the unique index is created. Deleted rows are the older
-- duplicates only. Their audio clips are left in place.

create extension if not exists pgcrypto with schema extensions;

alter table public.reading_session
  add column text_hash text;

comment on column public.reading_session.title is
  'Optional label. A blank field is stored as 未命名朗讀. Not copied from the passage.';

comment on column public.reading_session.text_hash is
  'SHA-256 hex of the passage after CRLF becomes LF. The app trims before writing.';

create or replace function public.reading_session_set_text_hash()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.text_hash := encode(
    extensions.digest(
      convert_to(replace(new.text, E'\r\n', E'\n'), 'UTF8'),
      'sha256'
    ),
    'hex'
  );
  return new;
end;
$$;

comment on function public.reading_session_set_text_hash() is
  'Stores the SHA-256 of the passage so replay and edit can find it.';

revoke all on function public.reading_session_set_text_hash() from public, anon, authenticated;

create trigger reading_session_set_text_hash
  before insert or update of text on public.reading_session
  for each row
  execute function public.reading_session_set_text_hash();

update public.reading_session
set text = text;

delete from public.reading_session
where id in (
  select id
  from (
    select
      id,
      row_number() over (
        partition by user_id, text_hash
        order by last_played_at desc, created_at desc, id desc
      ) as rn
    from public.reading_session
  ) ranked
  where rn > 1
);

alter table public.reading_session
  alter column text_hash set not null;

alter table public.reading_session
  add constraint reading_session_text_hash_format
  check (text_hash ~ '^[0-9a-f]{64}$');

create unique index reading_session_user_text_hash_idx
  on public.reading_session (user_id, text_hash);

alter table public.reading_session enable row level security;

grant select, insert, update, delete on table public.reading_session to authenticated;

grant all on table public.reading_session to service_role;
