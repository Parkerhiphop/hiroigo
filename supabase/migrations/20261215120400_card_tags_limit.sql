-- R5: at most 20 tags on one card. NOT VALID keeps older rows untouched;
-- every new insert and update is checked.

alter table public.card
  add constraint card_tags_limit check (cardinality(tags) <= 20) not valid;
