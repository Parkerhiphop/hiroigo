begin;

select plan(14);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '33333333-3333-3333-3333-333333333333',
    'authenticated', 'authenticated', 'alice-apply-review@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '44444444-4444-4444-4444-444444444444',
    'authenticated', 'authenticated', 'bob-apply-review@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(), now(), '', '', '', ''
  );

insert into public.card (id, user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
select '66666666-6666-4666-8666-666666666666', user_id, id,
  'vocab', 'apply-review', '生物', 'せいぶつ', '生物'
from public.deck
where user_id = '33333333-3333-3333-3333-333333333333' and is_default;

create function pg_temp.submit_review(
  log_id uuid,
  reviewed_at timestamptz,
  reps integer,
  fsrs_version text default 'ts-fsrs@5.4.2/FSRS-6'
)
returns table (duplicate boolean, last_review timestamptz, stored_reps integer, due timestamptz)
language plpgsql
as $$
begin
  return query
    select result.duplicate, result.last_review, result.reps, result.due
    from public.apply_review(
      log_id, '66666666-6666-4666-8666-666666666666', 'recognition',
      3, 0, 2, reviewed_at, reviewed_at, reviewed_at + interval '3 days',
      4.5, 5, 3, 0, reps, 0, 0, fsrs_version
    ) as result;
end;
$$;

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000001', '2026-12-07 02:00+00', 2) $$,
  $$ values (false, '2026-12-07 02:00+00'::timestamptz, 2, '2026-12-10 02:00+00'::timestamptz) $$,
  'the first review returns the persisted snapshot'
);
select is((select count(*) from public.review_log), 1::bigint, 'the first log is stored');
select is((select reps from public.review_state), 2, 'the first state is stored');

select results_eq(
  $$ select duplicate, stored_reps from pg_temp.submit_review('00000000-0000-4000-8000-000000000001', '2026-12-07 03:00+00', 99) $$,
  $$ values (true, 2) $$,
  'a replay with changed fields returns the original state'
);
select is((select count(*) from public.review_log), 1::bigint, 'the replay adds no log');
select is(
  (select due from public.review_state),
  '2026-12-10 02:00+00'::timestamptz,
  'a retry after a lost response preserves the persisted due time'
);

select results_eq(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000002', '2026-12-07 01:00+00', 1) $$,
  $$ values (false, '2026-12-07 02:00+00'::timestamptz, 2, '2026-12-10 02:00+00'::timestamptz) $$,
  'an older rating returns the newer state'
);
select is((select count(*) from public.review_log), 2::bigint, 'the older rating is stored');

select throws_ok(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000003', '2026-12-08 02:00+00', 3, '') $$,
  '23514',
  'new row for relation "review_state" violates check constraint "review_state_fsrs_version_length"',
  'a state write failure aborts the submission'
);
select is((select count(*) from public.review_log), 2::bigint, 'the failed submission rolls back its log');

insert into public.review_log (
  id, user_id, card_id, template, rating, state_before, state_after, reviewed_at,
  due_before, due_after, stability_after, difficulty_after,
  scheduled_days, elapsed_days, reps, lapses, learning_steps
)
select gen_random_uuid(), auth.uid(), '66666666-6666-4666-8666-666666666666',
  'recognition', 3, 0, 2, '2026-12-08 02:00+00'::timestamptz - n * interval '1 minute',
  now(), '2026-12-11 02:00+00', 4.5, 5, 3, 0, n + 7, 0, 0
from generate_series(1001, 0, -1) as history(n)
order by n desc;

select results_eq(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000004', '2026-12-07 00:00+00', 1) $$,
  $$ values (false, '2026-12-08 02:00+00'::timestamptz, 7, '2026-12-11 02:00+00'::timestamptz) $$,
  'an out-of-order submission restores the newest snapshot from more than 1000 logs'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
select throws_ok(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000001', '2026-12-07 02:00+00', 2) $$,
  '42501', 'card not found',
  'another user cannot replay a known log id to write or see the card state'
);

select set_config('request.jwt.claims', '{}', true);
select throws_ok(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000001', '2026-12-07 02:00+00', 2) $$,
  '42501', 'not authenticated',
  'the function requires an auth user'
);

reset role;
set local role anon;
select throws_ok(
  $$ select * from pg_temp.submit_review('00000000-0000-4000-8000-000000000001', '2026-12-07 02:00+00', 2) $$,
  '42501', 'permission denied for function apply_review',
  'anon cannot execute the function'
);

select * from finish();
rollback;
