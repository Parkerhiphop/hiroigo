-- S3.5c: lookup weight. Count and last-looked-up time order the dropdown
-- and break ties inside one Tokyo due day. They never change FSRS fields.
-- bump_word_lookup is security invoker, so RLS still applies.

create table public.word_lookup (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lemma_key text not null,
  reading_key text not null default '',
  lookup_count integer not null default 0,
  first_looked_up_at timestamptz not null default now(),
  last_looked_up_at timestamptz not null default now(),
  card_id uuid,
  constraint word_lookup_lemma_length check (char_length(lemma_key) between 1 and 200),
  constraint word_lookup_reading_length check (char_length(reading_key) <= 200),
  constraint word_lookup_count_nonnegative check (lookup_count >= 0),
  constraint word_lookup_user_lemma_reading unique (user_id, lemma_key, reading_key),
  constraint word_lookup_card_same_user
    foreign key (card_id, user_id)
    references public.card (id, user_id)
    on delete set null
);

comment on table public.word_lookup is
  'How often a person looked a word up. Ordering only; not an FSRS input.';

comment on column public.word_lookup.reading_key is
  'Hiragana reading. Empty when the reading is unknown.';

create index word_lookup_user_weight_idx
  on public.word_lookup (user_id, lookup_count desc, last_looked_up_at desc);

alter table public.word_lookup enable row level security;

revoke all on table public.word_lookup from public, anon, authenticated;

grant select, insert, update on table public.word_lookup to authenticated;

grant all on table public.word_lookup to service_role;

create policy word_lookup_select_own
  on public.word_lookup
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy word_lookup_insert_own
  on public.word_lookup
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy word_lookup_update_own
  on public.word_lookup
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.bump_word_lookup(
  p_lemma_key text,
  p_reading_key text default '',
  p_card_id uuid default null
)
returns public.word_lookup
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.word_lookup;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_lemma_key is null or char_length(btrim(p_lemma_key)) = 0 then
    raise exception 'lemma_key is required' using errcode = '23514';
  end if;

  insert into public.word_lookup (
    user_id,
    lemma_key,
    reading_key,
    lookup_count,
    first_looked_up_at,
    last_looked_up_at,
    card_id
  )
  values (
    uid,
    p_lemma_key,
    coalesce(p_reading_key, ''),
    1,
    now(),
    now(),
    p_card_id
  )
  on conflict (user_id, lemma_key, reading_key)
  do update set
    lookup_count = public.word_lookup.lookup_count + 1,
    last_looked_up_at = now(),
    card_id = coalesce(excluded.card_id, public.word_lookup.card_id)
  returning * into result;

  return result;
end;
$$;

comment on function public.bump_word_lookup(text, text, uuid) is
  'Atomic lookup increment for the signed-in user. RLS still applies.';

revoke all on function public.bump_word_lookup(text, text, uuid)
  from public, anon, authenticated;

grant execute on function public.bump_word_lookup(text, text, uuid) to authenticated;
grant execute on function public.bump_word_lookup(text, text, uuid) to service_role;
