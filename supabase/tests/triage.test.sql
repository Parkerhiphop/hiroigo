-- R6: quick-sort ratings only start new cards, are marked as triage, and
-- the latest one can be undone by its owner.
begin;

select plan(13);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '77777777-7777-7777-7777-777777777771',
    'authenticated', 'authenticated', 'alice-triage@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '77777777-7777-7777-7777-777777777772',
    'authenticated', 'authenticated', 'bob-triage@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), '', '', '', ''
  );

insert into public.card (id, user_id, deck_id, type, dedupe_key, lemma, reading, tags, created_at)
select v.id::uuid, d.user_id, d.id, 'vocab', v.key, v.key, 'よみ', v.tags::text[], v.created::timestamptz
from public.deck d
join (values
  ('b0000000-0000-4000-8000-000000000001', '77777777-7777-7777-7777-777777777771', 't1', '{單字書::N1}', '2026-01-01'),
  ('b0000000-0000-4000-8000-000000000002', '77777777-7777-7777-7777-777777777771', 't2', '{}', '2026-01-02'),
  ('b0000000-0000-4000-8000-000000000003', '77777777-7777-7777-7777-777777777771', 't3', '{}', '2026-01-03'),
  ('b0000000-0000-4000-8000-000000000004', '77777777-7777-7777-7777-777777777772', 't4', '{}', '2026-01-04')
) as v(id, owner, key, tags, created) on d.user_id = v.owner::uuid and d.is_default;

select throws_ok(
  $$insert into public.review_log (id, user_id, card_id, template, rating, state_before, state_after,
      reviewed_at, due_before, due_after, stability_after, difficulty_after, scheduled_days,
      elapsed_days, reps, lapses, learning_steps, source)
    values (gen_random_uuid(), '77777777-7777-7777-7777-777777777771',
      'b0000000-0000-4000-8000-000000000001', 'recognition', 3, 0, 2, now(), now(), now(),
      1, 5, 1, 0, 1, 0, 0, 'other')$$,
  '23514', null, 'source must be review or triage'
);

-- A card with real progress: t3 was reviewed normally.
insert into public.review_state (user_id, card_id, template, state, due, stability, difficulty,
  elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review, fsrs_version)
values ('77777777-7777-7777-7777-777777777771', 'b0000000-0000-4000-8000-000000000003',
  'recognition', 2, now() + interval '3 days', 3, 5, 0, 3, 1, 0, 0, now(), 'test');

select set_config(
  'request.jwt.claims',
  '{"sub":"77777777-7777-7777-7777-777777777771","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$select id, total from public.triage_cards(p_limit => 5)$$,
  $$values ('b0000000-0000-4000-8000-000000000001'::uuid, 2),
           ('b0000000-0000-4000-8000-000000000002'::uuid, 2)$$,
  'only the caller''s never-reviewed cards, oldest first'
);
select results_eq(
  $$select id from public.triage_cards(p_level => 1::smallint)$$,
  $$values ('b0000000-0000-4000-8000-000000000001'::uuid)$$,
  'filters by level'
);

select results_eq(
  $$select state from public.apply_triage(
      'c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001',
      'recognition', 4, now(), now() + interval '8 days', 2, 8, 3, 8, 1, 0, 'test')$$,
  $$values (2::smallint)$$,
  'triage starts the card'
);
select is(
  (select source from public.review_log where id = 'c0000000-0000-4000-8000-000000000001'),
  'triage',
  'the log is marked as triage'
);
select is(
  (select count(*)::integer from public.review_state where card_id = 'b0000000-0000-4000-8000-000000000001'),
  1,
  'one review state'
);
select throws_ok(
  $$select * from public.apply_triage(
      'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003',
      'recognition', 4, now(), now() + interval '8 days', 2, 8, 3, 8, 1, 0, 'test')$$,
  '23505', null, 'a card with progress cannot be triaged'
);
select throws_ok(
  $$select * from public.apply_triage(
      'c0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000004',
      'recognition', 4, now(), now() + interval '8 days', 2, 8, 3, 8, 1, 0, 'test')$$,
  '42501', null, 'another user''s card cannot be triaged'
);
select throws_ok(
  $$delete from public.review_log where id = 'c0000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'logs stay append-only outside undo'
);
select is(public.undo_triage('c0000000-0000-4000-8000-000000000001'), true, 'undo succeeds');
select is(
  (select count(*)::integer from public.review_state where card_id = 'b0000000-0000-4000-8000-000000000001')
  + (select count(*)::integer from public.review_log where card_id = 'b0000000-0000-4000-8000-000000000001'),
  0,
  'undo returns the card to new'
);
select is(public.undo_triage('c0000000-0000-4000-8000-000000000001'), false, 'undo twice does nothing');

select set_config(
  'request.jwt.claims',
  '{"sub":"77777777-7777-7777-7777-777777777772","role":"authenticated"}',
  true
);
select * from public.apply_triage(
  'c0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000004',
  'recognition', 1, now(), now() + interval '1 minute', 1, 0.2, 7, 0, 1, 0, 'test');
select set_config(
  'request.jwt.claims',
  '{"sub":"77777777-7777-7777-7777-777777777771","role":"authenticated"}',
  true
);
select is(
  public.undo_triage('c0000000-0000-4000-8000-000000000004'),
  false,
  'another user''s triage cannot be undone'
);

select * from finish();
rollback;
