-- R6: the quick difficulty sort counts as a card's first review. It is only
-- allowed while the card has no review state, so it never overwrites real
-- progress (including FSRS progress imported from Anki). The log is written
-- here with source 'triage'; apply_review then finds the same id, skips its
-- own insert, and updates review_state from that log as usual.

create function public.apply_triage(
  p_id uuid,
  p_card_id uuid,
  p_template text,
  p_rating integer,
  p_reviewed_at timestamptz,
  p_due_after timestamptz,
  p_state_after integer,
  p_stability_after double precision,
  p_difficulty_after double precision,
  p_scheduled_days integer,
  p_reps integer,
  p_learning_steps integer,
  p_fsrs_version text
)
returns table (state smallint, due timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.card where id = p_card_id and user_id = uid) then
    raise exception 'card not found' using errcode = '42501';
  end if;
  -- Serialize two tabs sorting the same card.
  perform pg_advisory_xact_lock(hashtextextended(p_card_id::text || p_template, 0));
  if exists (
    select 1 from public.review_state
    where user_id = uid and card_id = p_card_id and template = p_template
  ) then
    raise exception 'card already reviewed' using errcode = '23505';
  end if;

  insert into public.review_log (
    id, user_id, card_id, template, rating, state_before, state_after,
    reviewed_at, due_before, due_after, stability_after, difficulty_after,
    scheduled_days, elapsed_days, reps, lapses, learning_steps, source
  )
  values (
    p_id, uid, p_card_id, p_template, p_rating, 0, p_state_after,
    p_reviewed_at, p_reviewed_at, p_due_after, p_stability_after, p_difficulty_after,
    p_scheduled_days, 0, p_reps, 0, p_learning_steps, 'triage'
  );

  return query
  select applied.state, applied.due
  from public.apply_review(
    p_id, p_card_id, p_template, p_rating, 0, p_state_after,
    p_reviewed_at, p_reviewed_at, p_due_after, p_stability_after, p_difficulty_after,
    p_scheduled_days, 0, p_reps, 0, p_learning_steps, p_fsrs_version
  ) as applied;
end;
$$;

revoke all on function public.apply_triage(
  uuid, uuid, text, integer, timestamptz, timestamptz, integer,
  double precision, double precision, integer, integer, integer, text
) from public, anon;
grant execute on function public.apply_triage(
  uuid, uuid, text, integer, timestamptz, timestamptz, integer,
  double precision, double precision, integer, integer, integer, text
) to authenticated;
