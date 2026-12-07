create function public.apply_review(
  p_id uuid,
  p_card_id uuid,
  p_template text,
  p_rating integer,
  p_state_before integer,
  p_state_after integer,
  p_reviewed_at timestamptz,
  p_due_before timestamptz,
  p_due_after timestamptz,
  p_stability_after double precision,
  p_difficulty_after double precision,
  p_scheduled_days integer,
  p_elapsed_days integer,
  p_reps integer,
  p_lapses integer,
  p_learning_steps integer,
  p_fsrs_version text,
  p_duration_ms integer default null
)
returns table (
  duplicate boolean,
  state smallint,
  due timestamptz,
  stability double precision,
  difficulty double precision,
  elapsed_days integer,
  scheduled_days integer,
  reps integer,
  lapses integer,
  learning_steps integer,
  last_review timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  expected_template text;
  is_duplicate boolean;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select case when card.type = 'grammar' then 'cloze' else 'recognition' end
  into expected_template
  from public.card
  where card.id = p_card_id and card.user_id = uid;

  if not found then
    raise exception 'card not found' using errcode = '42501';
  end if;
  if p_template is distinct from expected_template then
    raise exception 'invalid review template' using errcode = '23514';
  end if;

  insert into public.review_log (
    id, user_id, card_id, template, rating, state_before, state_after,
    reviewed_at, due_before, due_after, stability_after, difficulty_after,
    scheduled_days, elapsed_days, reps, lapses, learning_steps, duration_ms
  )
  values (
    p_id, uid, p_card_id, p_template, p_rating, p_state_before, p_state_after,
    p_reviewed_at, p_due_before, p_due_after, p_stability_after, p_difficulty_after,
    p_scheduled_days, p_elapsed_days, p_reps, p_lapses, p_learning_steps, p_duration_ms
  )
  on conflict (id) do nothing;
  is_duplicate := not found;

  -- The conflict predicate checks freshness against the state row locked by the upsert.
  insert into public.review_state (
    user_id, card_id, template, state, due, stability, difficulty,
    elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review, fsrs_version
  )
  select
    log.user_id, log.card_id, log.template, log.state_after, log.due_after,
    log.stability_after, log.difficulty_after, log.elapsed_days, log.scheduled_days,
    log.reps, log.lapses, log.learning_steps, log.reviewed_at, p_fsrs_version
  from public.review_log as log
  where log.user_id = uid and log.card_id = p_card_id and log.template = p_template
  order by log.reviewed_at desc, log.id desc
  limit 1
  on conflict (user_id, card_id, template) do update set
    state = excluded.state,
    due = excluded.due,
    stability = excluded.stability,
    difficulty = excluded.difficulty,
    elapsed_days = excluded.elapsed_days,
    scheduled_days = excluded.scheduled_days,
    reps = excluded.reps,
    lapses = excluded.lapses,
    learning_steps = excluded.learning_steps,
    last_review = excluded.last_review,
    fsrs_version = excluded.fsrs_version
  where review_state.last_review is null or review_state.last_review < excluded.last_review;

  return query
  select
    is_duplicate, stored.state, stored.due, stored.stability, stored.difficulty,
    stored.elapsed_days, stored.scheduled_days, stored.reps, stored.lapses,
    stored.learning_steps, stored.last_review
  from public.review_state as stored
  where stored.user_id = uid and stored.card_id = p_card_id and stored.template = p_template;
end;
$$;

revoke all on function public.apply_review(
  uuid, uuid, text, integer, integer, integer, timestamptz, timestamptz, timestamptz,
  double precision, double precision, integer, integer, integer, integer, integer, text, integer
) from public, anon;

grant execute on function public.apply_review(
  uuid, uuid, text, integer, integer, integer, timestamptz, timestamptz, timestamptz,
  double precision, double precision, integer, integer, integer, integer, integer, text, integer
) to authenticated;
