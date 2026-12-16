alter table public.usage_event drop constraint if exists usage_event_kind_valid;

alter table public.usage_event
  add constraint usage_event_kind_valid check (
    kind in ('analyze', 'tts', 'interview_rewrite', 'transcribe', 'translate')
  );
