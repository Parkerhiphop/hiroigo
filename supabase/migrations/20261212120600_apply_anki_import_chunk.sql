-- A chunk, its GUID checkpoints, and its visible progress commit together.
create function public.apply_anki_import_chunk(
  p_user_id uuid, p_batch_id uuid, p_offset integer, p_notes jsonb, p_finish boolean
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  batch public.import_batch%rowtype;
  default_deck uuid;
  entry jsonb;
  payload jsonb;
  clip jsonb;
  clip_ids jsonb;
  context jsonb;
  issue jsonb;
  target_card uuid;
  head_clip uuid;
  attached_clip uuid;
  merged boolean;
  added integer := 0;
  joined integer := 0;
  failed integer := 0;
  skipped integer := 0;
  audio_files integer := 0;
  affected integer;
  result jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));

  select * into strict batch
    from public.import_batch where id = p_batch_id and user_id = p_user_id for update;
  if batch.status in ('done', 'partial')
    or coalesce((batch.counts->>'processed')::integer, 0) <> p_offset then
    return batch.counts;
  end if;
  if p_offset + jsonb_array_length(p_notes) > (batch.counts->>'total')::integer
    or p_finish <> (p_offset + jsonb_array_length(p_notes) = (batch.counts->>'total')::integer) then
    raise exception 'Invalid Anki import chunk';
  end if;
  select id into strict default_deck from public.deck where user_id = p_user_id and is_default;

  for entry in select value from jsonb_array_elements(p_notes) loop
    if exists (
      select 1 from public.anki_import_note
      where user_id = p_user_id and anki_guid = entry->>'guid'
    ) then
      continue;
    end if;
    if entry ? 'skip' then
      skipped := skipped + 1;
      batch.counts := jsonb_set(
        batch.counts, array[entry->>'skip'],
        to_jsonb(coalesce((batch.counts->>(entry->>'skip'))::integer, 0) + 1)
      );
      continue;
    end if;
    for issue in select value from jsonb_array_elements(entry->'issues') loop
      insert into public.import_error (user_id, batch_id, anki_note_id, reason, detail)
      values (p_user_id, p_batch_id, (entry->>'id')::bigint, issue->>'reason', issue->>'detail');
    end loop;
    if not (entry ? 'card') then
      failed := failed + 1;
      continue;
    end if;

    clip_ids := '{}'::jsonb;
    for clip in select value from jsonb_array_elements(entry->'clips') loop
      insert into public.audio_clip (user_id, text, text_hash, provider, model, voice, r2_key, bytes)
      values (p_user_id, clip->>'text', clip->>'hash', 'anki', 'anki-import', clip->>'hash',
        p_user_id::text || '/' || (clip->>'hash') || '.' || (clip->>'extension'),
        (clip->>'bytes')::integer)
      on conflict (user_id, text_hash, voice, model) do nothing;
      get diagnostics affected = row_count;
      audio_files := audio_files + affected;
      clip_ids := clip_ids || jsonb_build_object(clip->>'hash', (
        select id from public.audio_clip where user_id = p_user_id and text_hash = clip->>'hash'
          and voice = clip->>'hash' and model = 'anki-import'
      ));
    end loop;

    payload := entry->'card';
    head_clip := (clip_ids->>(entry->>'audio'))::uuid;
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, pattern,
        text, meaning_zh, notes, tags, audio_clip_id)
      values (p_user_id, default_deck, payload->>'type', payload->>'dedupe_key', payload->>'lemma',
        payload->>'reading', payload->>'pattern', payload->>'text', payload->>'meaning_zh',
        payload->>'notes', array(select jsonb_array_elements_text(payload->'tags')), head_clip)
      on conflict (user_id, dedupe_key) do nothing
      returning id into target_card;
    merged := target_card is null;
    if merged then
      select id, audio_clip_id into strict target_card, attached_clip
        from public.card where user_id = p_user_id and dedupe_key = payload->>'dedupe_key' for update;
      -- Fill an empty audio link, preserving all existing content and recordings.
      if attached_clip is null and head_clip is not null then
        update public.card set audio_clip_id = head_clip where id = target_card;
        attached_clip := head_clip;
      end if;
      joined := joined + 1;
    else
      added := added + 1;
    end if;
    for context in select value from jsonb_array_elements(entry->'contexts') loop
      insert into public.card_context (user_id, card_id, snippet, translation, note, audio_clip_id, created_at)
      values (p_user_id, target_card, context->>'snippet', context->>'translation',
        context->>'note', (clip_ids->>(context->>'audio'))::uuid, clock_timestamp());
    end loop;

    if merged and (jsonb_array_length(entry->'contexts') = 0
      or (head_clip is not null and head_clip is distinct from attached_clip)) then
      insert into public.card_context (user_id, card_id, snippet, audio_clip_id, created_at)
        values (p_user_id, target_card, entry->>'headline',
          case when head_clip is distinct from attached_clip then head_clip end, clock_timestamp());
    end if;

    insert into public.anki_import_note (user_id, anki_guid, anki_note_id, card_id, batch_id)
    values (p_user_id, entry->>'guid', (entry->>'id')::bigint, target_card, p_batch_id);
  end loop;

  result := batch.counts || jsonb_build_object(
    'processed', p_offset + jsonb_array_length(p_notes),
    'new', coalesce((batch.counts->>'new')::integer, 0) + added,
    'merged', coalesce((batch.counts->>'merged')::integer, 0) + joined,
    'failed', coalesce((batch.counts->>'failed')::integer, 0) + failed,
    'skipped', coalesce((batch.counts->>'skipped')::integer, 0) + skipped,
    'audioFiles', coalesce((batch.counts->>'audioFiles')::integer, 0) + audio_files
  );
  update public.import_batch set
    counts = result,
    status = case when not p_finish then 'running'
      when exists (select 1 from public.import_error where batch_id = p_batch_id) then 'partial'
      else 'done' end,
    finished_at = case when p_finish then now() end
  where id = p_batch_id;
  return result;
end;
$$;

revoke all on function public.apply_anki_import_chunk(uuid, uuid, integer, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_anki_import_chunk(uuid, uuid, integer, jsonb, boolean)
  to service_role;
