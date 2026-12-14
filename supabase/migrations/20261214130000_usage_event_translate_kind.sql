-- R1.6 logs Google Translate calls as kind 'translate'. Dropping and re-adding
-- the check is idempotent, and every existing row still satisfies it.
-- Translate stores character counts in input_tokens, like TTS.

alter table public.usage_event drop constraint if exists usage_event_kind_valid;

alter table public.usage_event
  add constraint usage_event_kind_valid check (
    kind in ('analyze', 'tts', 'interview_rewrite', 'transcribe', 'translate')
  );
