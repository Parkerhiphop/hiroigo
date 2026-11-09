-- S1 cards: a default deck per user, cards with a per-user dedupe key,
-- and example contexts. Source and JMdict tables are later slices.
--
-- The cloud project does not auto-expose new tables. anon receives nothing.
-- authenticated receives table DML only; RLS still limits rows to auth.uid().

create table public.deck (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deck_name_length check (char_length(name) between 1 and 80),
  constraint deck_id_user_unique unique (id, user_id)
);

comment on table public.deck is
  'A user-owned deck. Signup creates one default deck.';

create unique index deck_one_default_per_user
  on public.deck (user_id)
  where is_default;

create index deck_user_id_idx on public.deck (user_id);

create table public.card (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  dedupe_key text not null,
  lemma text,
  reading text,
  pattern text,
  text text,
  meaning_zh text,
  notes text,
  tags text[] not null default '{}'::text[],
  deck_id uuid not null,
  dict_entry_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint card_type_valid check (type in ('vocab', 'grammar', 'sentence')),
  constraint card_dedupe_key_length check (char_length(dedupe_key) between 1 and 4500),
  constraint card_payload_matches_type check (
    case type
      when 'vocab' then
        lemma is not null
        and char_length(btrim(lemma)) > 0
        and reading is not null
        and char_length(btrim(reading)) > 0
      when 'grammar' then
        pattern is not null and char_length(btrim(pattern)) > 0
      when 'sentence' then
        text is not null and char_length(btrim(text)) > 0
      else false
    end
  ),
  constraint card_user_dedupe_key unique (user_id, dedupe_key),
  constraint card_id_user_unique unique (id, user_id),
  constraint card_deck_same_user
    foreign key (deck_id, user_id)
    references public.deck (id, user_id)
    on delete cascade
);

comment on table public.card is
  'A saved vocab, grammar, or sentence card. One row per user and dedupe key.';

comment on column public.card.dict_entry_id is
  'Reserved for a JMdict entry in S2. No foreign key yet.';

comment on column public.card.dedupe_key is
  'Normalized identity. Unique per user; different users may share a key.';

create index card_user_type_created_idx
  on public.card (user_id, type, created_at desc);

create table public.card_context (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  source_id uuid,
  snippet text not null,
  translation text,
  note text,
  created_at timestamptz not null default now(),
  constraint card_context_snippet_length check (
    char_length(btrim(snippet)) between 1 and 4000
  ),
  constraint card_context_card_same_user
    foreign key (card_id, user_id)
    references public.card (id, user_id)
    on delete cascade
);

comment on table public.card_context is
  'An example attached to a card. Merging a duplicate adds a row here and does not change the card.';

comment on column public.card_context.source_id is
  'Reserved for a future source table. Nullable and unconstrained for now.';

create index card_context_card_created_idx
  on public.card_context (card_id, created_at);

create index card_context_user_id_idx on public.card_context (user_id);

alter table public.deck enable row level security;
alter table public.card enable row level security;
alter table public.card_context enable row level security;

revoke all on table public.deck from public, anon, authenticated;
revoke all on table public.card from public, anon, authenticated;
revoke all on table public.card_context from public, anon, authenticated;

grant select, insert, update, delete on table public.deck to authenticated;
grant select, insert, update, delete on table public.card to authenticated;
grant select, insert, update, delete on table public.card_context to authenticated;

grant all on table public.deck to service_role;
grant all on table public.card to service_role;
grant all on table public.card_context to service_role;

create policy deck_select_own
  on public.deck
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy deck_insert_own
  on public.deck
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy deck_update_own
  on public.deck
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy deck_delete_own
  on public.deck
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create policy card_select_own
  on public.card
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy card_insert_own
  on public.card
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy card_update_own
  on public.card
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy card_delete_own
  on public.card
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create policy card_context_select_own
  on public.card_context
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy card_context_insert_own
  on public.card_context
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy card_context_update_own
  on public.card_context
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy card_context_delete_own
  on public.card_context
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create trigger deck_set_updated_at
  before update on public.deck
  for each row
  execute function public.set_updated_at();

create trigger card_set_updated_at
  before update on public.card
  for each row
  execute function public.set_updated_at();

-- Extend the signup trigger. Existing profiles (created before this migration)
-- get a default deck from the backfill below.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  );

  insert into public.deck (user_id, name, is_default)
  values (new.id, '預設牌組', true);

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

insert into public.deck (user_id, name, is_default)
select profiles.id, '預設牌組', true
from public.profiles
where not exists (
  select 1
  from public.deck
  where deck.user_id = profiles.id
    and deck.is_default
);
