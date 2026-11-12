-- S2.5 records interview rewrites and voice transcripts on the tables S2
-- already created. Dropping and re-adding the checks is idempotent: a second
-- run removes the wider check and writes the same definition back.
-- Existing analyze and tts rows still satisfy it. This file does not create
-- tables or change columns.

alter table public.source drop constraint if exists source_kind_valid;

alter table public.source
  add constraint source_kind_valid check (kind in ('analyze', 'interview'));

alter table public.usage_event drop constraint if exists usage_event_kind_valid;

alter table public.usage_event
  add constraint usage_event_kind_valid check (
    kind in ('analyze', 'tts', 'interview_rewrite', 'transcribe')
  );
