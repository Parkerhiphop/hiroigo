-- S2 AI analysis. One source row per successful model interaction, and an
-- append-only usage ledger for every provider call. card.source_id and the
-- already-reserved card_context.source_id both point at that source.
--
-- Safe to re-run: tables, columns, and indexes are created only when missing,
-- policies are dropped and recreated, and grants are revoked then granted.
-- The cloud project does not auto-expose new tables. anon receives nothing.
-- authenticated receives table DML only; RLS still limits rows to auth.uid().
-- usage_event is insert-and-select only so a signed-in user cannot rewrite
-- the ledger.

create table if not exists public.source (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  raw_input text not null,
  ai_output jsonb not null,
  created_at timestamptz not null default now(),
  constraint source_kind_valid check (kind in ('analyze')),
  constraint source_raw_input_length check (
    char_length(btrim(raw_input)) between 1 and 8000
  ),
  constraint source_ai_output_size check (
    octet_length(ai_output::text) between 2 and 200000
  ),
  constraint source_id_user_unique unique (id, user_id)
);

comment on table public.source is
  'One successful AI interaction. Cards saved from it point back here.';

comment on column public.source.kind is
  'Feature that produced the row. S2 writes analyze.';

comment on column public.source.ai_output is
  'Validated model JSON: result plus suggestedCards.';

create table if not exists public.usage_event (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  est_cost numeric(14, 8) not null default 0,
  created_at timestamptz not null default now(),
  constraint usage_event_kind_valid check (kind in ('analyze')),
  constraint usage_event_provider_valid check (provider in ('gemini', 'fake')),
  constraint usage_event_model_length check (char_length(model) between 1 and 120),
  constraint usage_event_tokens_nonnegative check (
    input_tokens >= 0 and output_tokens >= 0
  ),
  constraint usage_event_cost_nonnegative check (est_cost >= 0)
);

comment on table public.usage_event is
  'One row per AI provider call, including a validation retry and a failed call.';

comment on column public.usage_event.est_cost is
  'Estimated USD for the paid Gemini standard tier. Fake calls store 0.';

create index if not exists source_user_created_idx
  on public.source (user_id, created_at desc);

create index if not exists usage_event_user_created_idx
  on public.usage_event (user_id, created_at desc);

alter table public.card add column if not exists source_id uuid;

comment on column public.card.source_id is
  'The analysis that suggested this card. Null when the card was typed by hand.';

comment on column public.card_context.source_id is
  'The analysis this example came from. Nullable.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'card_source_same_user'
  ) then
    alter table public.card
      add constraint card_source_same_user
      foreign key (source_id, user_id)
      references public.source (id, user_id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'card_context_source_same_user'
  ) then
    alter table public.card_context
      add constraint card_context_source_same_user
      foreign key (source_id, user_id)
      references public.source (id, user_id)
      on delete set null;
  end if;
end
$$;

create index if not exists card_source_id_idx
  on public.card (source_id)
  where source_id is not null;

alter table public.source enable row level security;
alter table public.usage_event enable row level security;

revoke all on table public.source from public, anon, authenticated;
revoke all on table public.usage_event from public, anon, authenticated;

grant select, insert, update, delete on table public.source to authenticated;
grant select, insert on table public.usage_event to authenticated;

grant all on table public.source to service_role;
grant all on table public.usage_event to service_role;

drop policy if exists source_select_own on public.source;
drop policy if exists source_insert_own on public.source;
drop policy if exists source_update_own on public.source;
drop policy if exists source_delete_own on public.source;
drop policy if exists usage_event_select_own on public.usage_event;
drop policy if exists usage_event_insert_own on public.usage_event;

create policy source_select_own
  on public.source
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy source_insert_own
  on public.source
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy source_update_own
  on public.source
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy source_delete_own
  on public.source
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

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
