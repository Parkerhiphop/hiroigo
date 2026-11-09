-- S2 may create public.usage_event. This migration only creates the shared
-- shape when that table is still missing, and it does not alter an existing one.
-- For kind = 'tts', input_tokens stores the source character count (the daily
-- cap), output_tokens stores estimated audio tokens, and est_cost is USD.

do $usage_event$
begin
  if to_regclass('public.usage_event') is null then
    create table public.usage_event (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users (id) on delete cascade,
      kind text not null,
      provider text not null,
      model text,
      input_tokens integer,
      output_tokens integer,
      est_cost numeric,
      created_at timestamptz not null default now(),
      constraint usage_event_kind_length check (char_length(kind) between 1 and 40),
      constraint usage_event_provider_length check (char_length(provider) between 1 and 40)
    );

    comment on table public.usage_event is
      'Provider usage. TTS rows store character counts in input_tokens.';

    create index usage_event_user_kind_created_idx
      on public.usage_event (user_id, kind, created_at desc);

    alter table public.usage_event enable row level security;

    revoke all on table public.usage_event from public, anon, authenticated;

    grant select, insert on table public.usage_event to authenticated;

    grant all on table public.usage_event to service_role;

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
  end if;
end
$usage_event$;
