-- Keep the card, example and first lookup in a single transaction under caller RLS.
create function public.save_dictionary_card(
  p_entry_id uuid,
  p_dedupe_key text,
  p_lemma text,
  p_reading text,
  p_meaning text,
  p_snippet text,
  p_translation text,
  p_lemma_key text,
  p_reading_key text
)
returns table (card_id uuid, duplicate boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  saved_id uuid;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Two spellings of the same entry may have different card dedupe keys.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(uid::text || ':' || p_entry_id::text, 0)
  );

  select c.id into saved_id
  from public.card c
  where c.user_id = uid
    and (c.dedupe_key = p_dedupe_key or c.dict_entry_id = p_entry_id)
  order by (c.dedupe_key = p_dedupe_key) desc, c.id
  limit 1;

  if found then
    return query select saved_id, true;
    return;
  end if;

  insert into public.card (
    user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh, dict_entry_id
  )
  values (
    uid,
    (select id from public.deck where user_id = uid and is_default),
    'vocab', p_dedupe_key, p_lemma, p_reading, p_meaning, p_entry_id
  )
  on conflict (user_id, dedupe_key) do nothing
  returning id into saved_id;

  if saved_id is null then
    select c.id into strict saved_id from public.card c
      where c.user_id = uid and c.dedupe_key = p_dedupe_key;
    return query select saved_id, true;
    return;
  end if;

  if p_snippet <> '' then
    insert into public.card_context (user_id, card_id, snippet, translation)
    values (uid, saved_id, p_snippet, nullif(p_translation, ''));
  end if;

  perform public.bump_word_lookup(p_lemma_key, p_reading_key, saved_id, 'vocab');
  return query select saved_id, false;
end;
$$;

revoke all on function public.save_dictionary_card(uuid, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.save_dictionary_card(uuid, text, text, text, text, text, text, text, text)
  to authenticated;
