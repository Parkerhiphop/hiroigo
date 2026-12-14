alter table public.card add constraint card_dict_entry_id_fkey
  foreign key (dict_entry_id) references public.dict_entry (id) on delete set null;

create index card_dict_entry_id_idx on public.card (dict_entry_id)
  where dict_entry_id is not null;

comment on column public.card.dict_entry_id is
  'JMdict reference for a card created from a dictionary entry.';
