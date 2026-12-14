-- R5: tag filters and tag counts.

create index card_tags_gin_idx on public.card using gin (tags);
