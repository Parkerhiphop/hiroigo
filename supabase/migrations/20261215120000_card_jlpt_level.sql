-- R5: JLPT level for a card, 1 (N1) through 5 (N5). Null means no level.
-- A reference only: JLPT has not published official lists since 2010.

alter table public.card
  add column jlpt_level smallint,
  add constraint card_jlpt_level_range check (jlpt_level between 1 and 5);

comment on column public.card.jlpt_level is
  'JLPT level 1-5 (N1-N5), filled from Anki deck tags or set by hand. Null when unknown.';

create index card_user_jlpt_level_idx on public.card (user_id, jlpt_level)
  where jlpt_level is not null;
