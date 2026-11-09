-- Shared provider ledger. S2 (20261109120000_create_ai_tables.sql) may create
-- public.usage_event first and only allow kind 'analyze' plus providers
-- 'gemini' and 'fake'. This migration creates the same columns when the table
-- is still missing, then widens those checks so either order accepts
-- kind 'tts' and provider 'chirp3'. It does not drop the table or rewrite rows.
--
-- For kind = 'tts', input_tokens is the source character count (the daily cap),
-- output_tokens is estimated audio tokens, and est_cost is USD.

create table if not exists public.usage_event (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  est_cost numeric(14, 8) not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.usage_event is
  'One row per provider call. analyze rows are S2; tts rows store character counts in input_tokens.';

create index if not exists usage_event_user_kind_created_idx
  on public.usage_event (user_id, kind, created_at desc);

alter table public.usage_event enable row level security;

revoke all on table public.usage_event from public, anon, authenticated;

grant select, insert on table public.usage_event to authenticated;

grant all on table public.usage_event to service_role;

drop policy if exists usage_event_select_own on public.usage_event;
drop policy if exists usage_event_insert_own on public.usage_event;

create policy usage_event_select_own
  on public.usage_event
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy usage_event_insert_own
  on public.usage_event
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

alter table public.usage_event drop constraint if exists usage_event_kind_valid;
alter table public.usage_event drop constraint if exists usage_event_kind_length;
alter table public.usage_event
  add constraint usage_event_kind_valid check (kind in ('analyze', 'tts'));

alter table public.usage_event drop constraint if exists usage_event_provider_valid;
alter table public.usage_event drop constraint if exists usage_event_provider_length;
alter table public.usage_event
  add constraint usage_event_provider_valid
  check (provider in ('gemini', 'fake', 'chirp3'));
