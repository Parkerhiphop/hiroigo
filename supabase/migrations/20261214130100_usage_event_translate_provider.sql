-- R1.6 adds Google Cloud Translation as a usage provider. Dropping and
-- re-adding the check is idempotent, and every existing row still satisfies it.

alter table public.usage_event drop constraint if exists usage_event_provider_valid;

alter table public.usage_event
  add constraint usage_event_provider_valid
  check (provider in ('gemini', 'fake', 'chirp3', 'google_translate'));
