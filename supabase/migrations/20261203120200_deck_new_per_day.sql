-- S3a: how many unseen cards may start review on one Tokyo day.

alter table public.deck
  add column new_per_day smallint not null default 10;

alter table public.deck
  add constraint deck_new_per_day_range check (new_per_day between 0 and 200);

comment on column public.deck.new_per_day is
  'New cards that may enter review on one Tokyo day. 0 through 200.';
