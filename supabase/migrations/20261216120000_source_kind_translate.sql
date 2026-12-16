alter table public.source drop constraint if exists source_kind_valid;

alter table public.source
  add constraint source_kind_valid check (kind in ('analyze', 'interview', 'translate'));
