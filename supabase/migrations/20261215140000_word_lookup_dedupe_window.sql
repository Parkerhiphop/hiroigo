create or replace function public.bump_word_lookup(
  p_lemma_key text,
  p_reading_key text default '',
  p_card_id uuid default null,
  p_kind text default 'vocab'
)
returns public.word_lookup
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.word_lookup;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_lemma_key is null or char_length(btrim(p_lemma_key)) = 0 then
    raise exception 'lemma_key is required' using errcode = '23514';
  end if;
  if p_kind is distinct from 'vocab' and p_kind is distinct from 'grammar' then
    raise exception 'kind must be vocab or grammar' using errcode = '23514';
  end if;

  insert into public.word_lookup (
    user_id,
    kind,
    lemma_key,
    reading_key,
    lookup_count,
    first_looked_up_at,
    last_looked_up_at,
    card_id
  )
  values (
    uid,
    p_kind,
    p_lemma_key,
    coalesce(p_reading_key, ''),
    1,
    now(),
    now(),
    p_card_id
  )
  on conflict (user_id, kind, lemma_key, reading_key)
  do update set
    lookup_count = case
      when public.word_lookup.last_looked_up_at > now() - interval '5 minutes'
        then public.word_lookup.lookup_count
      else public.word_lookup.lookup_count + 1
    end,
    last_looked_up_at = case
      when public.word_lookup.last_looked_up_at > now() - interval '5 minutes'
        then public.word_lookup.last_looked_up_at
      else now()
    end,
    card_id = coalesce(excluded.card_id, public.word_lookup.card_id)
  returning * into result;

  return result;
end;
$$;

comment on function public.bump_word_lookup(text, text, uuid, text) is
  'Atomic lookup increment for the signed-in user with a fixed 5-minute window per lookup row. RLS still applies. Does not write FSRS fields.';

revoke all on function public.bump_word_lookup(text, text, uuid, text)
  from public, anon, authenticated;

grant execute on function public.bump_word_lookup(text, text, uuid, text) to authenticated;
grant execute on function public.bump_word_lookup(text, text, uuid, text) to service_role;
