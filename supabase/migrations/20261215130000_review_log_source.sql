-- R6: where a review came from. 'triage' is the quick difficulty sort of
-- new cards; everything else is a normal review.

alter table public.review_log
  add column source text not null default 'review',
  add constraint review_log_source_valid check (source in ('review', 'triage'));

comment on column public.review_log.source is
  'review: a normal review. triage: the first rating from the quick difficulty sort.';
