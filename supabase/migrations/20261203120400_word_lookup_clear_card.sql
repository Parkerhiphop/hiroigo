-- ON DELETE SET NULL on a composite key also nulls user_id, which is not
-- nullable. Clear only card_id when the card goes away.

alter table public.word_lookup
  drop constraint word_lookup_card_same_user;

alter table public.word_lookup
  add constraint word_lookup_card_same_user
  foreign key (card_id, user_id)
  references public.card (id, user_id)
  on delete set null (card_id);
