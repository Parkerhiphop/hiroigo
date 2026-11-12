-- S1.5 stored TTS clips. One row per user, normalized text, voice, and model.
-- The bytes live in private R2 under {user_id}/. anon receives nothing.
-- authenticated receives table DML; RLS still limits rows to auth.uid().

create table public.audio_clip (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null,
  text_hash text not null,
  provider text not null,
  model text not null,
  voice text not null,
  r2_key text not null,
  duration_ms integer,
  bytes integer not null,
  created_at timestamptz not null default now(),
  constraint audio_clip_text_length check (char_length(text) between 1 and 2000),
  constraint audio_clip_text_hash_format check (text_hash ~ '^[0-9a-f]{64}$'),
  constraint audio_clip_provider_length check (char_length(provider) between 1 and 40),
  constraint audio_clip_model_length check (char_length(model) between 1 and 80),
  constraint audio_clip_voice_length check (char_length(voice) between 1 and 80),
  constraint audio_clip_r2_key_length check (char_length(r2_key) between 1 and 300),
  constraint audio_clip_bytes_positive check (bytes > 0),
  constraint audio_clip_duration_nonnegative check (duration_ms is null or duration_ms >= 0),
  constraint audio_clip_r2_key_owner check (r2_key like user_id::text || '/%'),
  constraint audio_clip_user_hash_voice_model unique (user_id, text_hash, voice, model)
);

comment on table public.audio_clip is
  'A generated clip stored in R2. Reused until the owner asks to regenerate it.';

comment on column public.audio_clip.text_hash is
  'SHA-256 of the normalized sentence. Voice and model are separate unique columns.';

comment on column public.audio_clip.r2_key is
  'Private R2 object key. Always starts with the owner id.';

create index audio_clip_user_created_idx
  on public.audio_clip (user_id, created_at desc);

alter table public.audio_clip enable row level security;

revoke all on table public.audio_clip from public, anon, authenticated;

grant select, insert, update, delete on table public.audio_clip to authenticated;

grant all on table public.audio_clip to service_role;

create policy audio_clip_select_own
  on public.audio_clip
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy audio_clip_insert_own
  on public.audio_clip
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy audio_clip_update_own
  on public.audio_clip
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy audio_clip_delete_own
  on public.audio_clip
  for delete
  to authenticated
  using (user_id = (select auth.uid()));
