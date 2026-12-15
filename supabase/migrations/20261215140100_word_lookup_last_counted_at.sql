alter table public.word_lookup
  add column last_counted_at timestamptz not null default now();

update public.word_lookup
set last_counted_at = last_looked_up_at;

comment on column public.word_lookup.last_counted_at is
  'When lookup_count last increased. Start of the 5-minute window.';
