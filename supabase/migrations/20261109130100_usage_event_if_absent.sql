-- S2's 20261109120000_create_ai_tables.sql is already applied in production.
-- It created public.usage_event and only allows kind 'analyze' and providers
-- 'gemini' and 'fake'. This later migration does not create or alter columns.
-- Dropping and re-adding the two checks is idempotent: a second run removes
-- the wider check and writes the same definition back. Existing analyze rows
-- still satisfy it. TTS stores character counts in input_tokens.

alter table public.usage_event drop constraint if exists usage_event_kind_valid;

alter table public.usage_event
  add constraint usage_event_kind_valid check (kind in ('analyze', 'tts'));

alter table public.usage_event drop constraint if exists usage_event_provider_valid;

alter table public.usage_event
  add constraint usage_event_provider_valid
  check (provider in ('gemini', 'fake', 'chirp3'));
