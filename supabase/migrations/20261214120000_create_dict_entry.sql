create table public.dict_entry (
  id uuid primary key default gen_random_uuid(),
  jmdict_seq integer not null unique,
  kanji text[] not null default '{}',
  kana text[] not null,
  common boolean not null default false,
  senses jsonb not null,
  constraint dict_entry_kana_required check (cardinality(kana) > 0),
  constraint dict_entry_senses_shape check (
    jsonb_typeof(senses) = 'array'
    and jsonb_array_length(senses) between 1 and 3
    and not jsonb_path_exists(senses, '$[*] ? (@.gloss.size() > 3)')
  )
);

comment on table public.dict_entry is
  'Shared JMdict reference entries, with no user_id because they are not user-owned.';

create index dict_entry_kanji_idx on public.dict_entry using gin (kanji);
create index dict_entry_kana_idx on public.dict_entry using gin (kana);

alter table public.dict_entry enable row level security;
revoke all on table public.dict_entry from public, anon, authenticated;
grant select on table public.dict_entry to authenticated;
grant all on table public.dict_entry to service_role;

create policy dict_entry_select on public.dict_entry
  for select to authenticated using (true);
