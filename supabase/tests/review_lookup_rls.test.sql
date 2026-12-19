-- S3a review rows and S3.5c lookup weight stay on their owner.
-- anon has no grants. review_log cannot be updated or deleted.
-- bump_word_lookup increments atomically for the signed-in user.
begin;

select plan(44);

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
    'authenticated', 'authenticated', 'alice-review@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '44444444-4444-4444-4444-444444444444',
    'authenticated', 'authenticated', 'bob-review@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(), now(), '', '', '', ''
  );

select results_eq(
  $$ select new_per_day from public.deck where user_id = '33333333-3333-3333-3333-333333333333' $$,
  $$ values (10::smallint) $$,
  'a new deck starts at 10 new cards a day'
);

select ok(
  has_table_privilege('authenticated', 'public.review_state', 'SELECT')
    and has_table_privilege('authenticated', 'public.review_state', 'INSERT')
    and has_table_privilege('authenticated', 'public.review_state', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.review_state', 'DELETE'),
  'authenticated can read and write review state, not delete it'
);
select ok(
  has_table_privilege('authenticated', 'public.review_log', 'SELECT')
    and has_table_privilege('authenticated', 'public.review_log', 'INSERT')
    and not has_table_privilege('authenticated', 'public.review_log', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.review_log', 'DELETE'),
  'authenticated can read and insert review logs only'
);
select ok(
  has_table_privilege('authenticated', 'public.word_lookup', 'SELECT')
    and has_table_privilege('authenticated', 'public.word_lookup', 'INSERT')
    and has_table_privilege('authenticated', 'public.word_lookup', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.word_lookup', 'DELETE'),
  'authenticated can read and write lookup weight, not delete it'
);
select ok(
  not has_table_privilege('anon', 'public.review_state', 'SELECT')
    and not has_table_privilege('anon', 'public.review_log', 'SELECT')
    and not has_table_privilege('anon', 'public.word_lookup', 'SELECT')
    and not has_function_privilege('anon', 'public.bump_word_lookup(text, text, uuid, text)', 'EXECUTE'),
  'anon has no privileges on review rows, lookups, or the bump function'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.bump_word_lookup(text, text, uuid, text)',
    'EXECUTE'
  ),
  'authenticated can execute the lookup bump'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
    select '33333333-3333-3333-3333-333333333333', id, 'vocab', 'alice-review', '生物', 'せいぶつ', '生物'
    from public.deck
    returning lemma
  $$,
  $$ values ('生物'::text) $$,
  'alice inserts her card'
);

select results_eq(
  $$
    insert into public.review_state (
      user_id, card_id, template, state, due, stability, difficulty,
      elapsed_days, scheduled_days, reps, lapses, learning_steps, fsrs_version
    )
    select
      user_id, id, 'recognition', 2, now(), 4.5, 5,
      1, 3, 2, 0, 0, 'ts-fsrs@5.4.2/FSRS-6'
    from public.card
    where dedupe_key = 'alice-review'
    returning template
  $$,
  $$ values ('recognition'::text) $$,
  'alice stores her review state'
);

select results_eq(
  $$
    insert into public.review_log (
      id, user_id, card_id, template, rating, state_before, state_after, reviewed_at,
      due_before, due_after, stability_after, difficulty_after,
      scheduled_days, elapsed_days, reps, lapses, learning_steps
    )
    select
      '55555555-5555-5555-5555-555555555555',
      user_id, id, 'recognition', 3, 0, 2, now(),
      now(), now() + interval '3 days', 4.5, 5,
      3, 0, 1, 0, 0
    from public.card
    where dedupe_key = 'alice-review'
    returning rating
  $$,
  $$ values (3::smallint) $$,
  'alice inserts a review log'
);

select throws_ok(
  $$
    insert into public.review_log (
      id, user_id, card_id, template, rating, state_before, state_after, reviewed_at,
      due_before, due_after, stability_after, difficulty_after,
      scheduled_days, elapsed_days, reps, lapses, learning_steps
    )
    select
      '55555555-5555-5555-5555-555555555555',
      user_id, id, 'recognition', 4, 2, 2, now(),
      now(), now(), 1, 1, 1, 0, 2, 0, 0
    from public.card
    where dedupe_key = 'alice-review'
  $$,
  '23505',
  'duplicate key value violates unique constraint "review_log_pkey"',
  'the same review log id cannot be inserted twice'
);

select throws_ok(
  $$ update public.review_log set rating = 1 $$,
  '42501',
  'permission denied for table review_log',
  'authenticated cannot update a review log'
);

select throws_ok(
  $$ delete from public.review_log $$,
  '42501',
  'permission denied for table review_log',
  'authenticated cannot delete a review log'
);

select throws_ok(
  $$ delete from public.review_state $$,
  '42501',
  'permission denied for table review_state',
  'authenticated cannot delete review state'
);

select results_eq(
  $$
    select lookup_count from public.bump_word_lookup(
      '生物',
      'せいぶつ',
      (select id from public.card where dedupe_key = 'alice-review')
    )
  $$,
  $$ values (1) $$,
  'the first lookup stores a count of 1'
);

reset role;
update public.word_lookup
set last_counted_at = now() - interval '6 minutes'
where user_id = '33333333-3333-3333-3333-333333333333'
  and kind = 'vocab' and lemma_key = '生物' and reading_key = 'せいぶつ';
set local role authenticated;

select results_eq(
  $$
    select last_counted_at from public.word_lookup
    where kind = 'vocab' and lemma_key = '生物' and reading_key = 'せいぶつ'
  $$,
  $$ values (now() - interval '6 minutes') $$,
  'the vocab lookup is outside the five-minute window'
);

select results_eq(
  $$ select lookup_count from public.bump_word_lookup('生物', 'せいぶつ', null) $$,
  $$ values (2) $$,
  'the second lookup increments to 2 after the window'
);

select results_eq(
  $$ select kind from public.word_lookup where lemma_key = '生物' $$,
  $$ values ('vocab'::text) $$,
  'a word lookup defaults to kind vocab'
);

create temp table fsrs_snapshot as
select due, stability, difficulty from public.review_state;

select results_eq(
  $$ select lookup_count from public.bump_word_lookup('〜わけにはいかない', '', null, 'grammar') $$,
  $$ values (1) $$,
  'a grammar pattern starts its own count'
);

reset role;
update public.word_lookup
set last_counted_at = now() - interval '6 minutes'
where user_id = '33333333-3333-3333-3333-333333333333'
  and kind = 'grammar' and lemma_key = '〜わけにはいかない' and reading_key = '';
set local role authenticated;

select results_eq(
  $$
    select last_counted_at from public.word_lookup
    where kind = 'grammar' and lemma_key = '〜わけにはいかない' and reading_key = ''
  $$,
  $$ values (now() - interval '6 minutes') $$,
  'the grammar lookup is outside the five-minute window'
);

select results_eq(
  $$ select lookup_count from public.bump_word_lookup('〜わけにはいかない', '', null, 'grammar') $$,
  $$ values (2) $$,
  'the grammar pattern increments separately'
);

select results_eq(
  $$ select lookup_count from public.word_lookup where lemma_key = '生物' and kind = 'vocab' $$,
  $$ values (2) $$,
  'a grammar bump does not change the vocab count'
);

select results_eq(
  $$
    select count(*) from public.word_lookup
    where lemma_key = '同じ'
  $$,
  $$ values (0::bigint) $$,
  'the shared-lemma fixture starts empty'
);

select lives_ok(
  $$ select public.bump_word_lookup('同じ', '', null, 'vocab') $$,
  'vocab kind accepts an empty reading'
);

select lives_ok(
  $$ select public.bump_word_lookup('同じ', '', null, 'grammar') $$,
  'the same key can also exist as grammar'
);

select results_eq(
  $$ select count(*) from public.word_lookup where lemma_key = '同じ' $$,
  $$ values (2::bigint) $$,
  'vocab and grammar rows do not share a unique key'
);

select results_eq(
  $$ select stability, difficulty, due from public.review_state $$,
  $$ select stability, difficulty, due from fsrs_snapshot $$,
  'lookup bumps do not change FSRS due, stability, or difficulty'
);

select throws_ok(
  $$ select public.bump_word_lookup('生物', 'せいぶつ', null, 'other') $$,
  '23514',
  'kind must be vocab or grammar',
  'lookup kind is only vocab or grammar'
);

select throws_ok(
  $$
    insert into public.review_state (
      user_id, card_id, template, state, due, stability, difficulty,
      elapsed_days, scheduled_days, reps, lapses, learning_steps, fsrs_version
    )
    select
      user_id, id, 'recognition', 2, now(), 1, 1,
      0, 1, 1, 0, 0, 'ts-fsrs@5.4.2/FSRS-6'
    from public.card
    where dedupe_key = 'alice-review'
  $$,
  '23505',
  'duplicate key value violates unique constraint "review_state_user_card_template"',
  'one template has one review state per card'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$ select count(*) from public.review_state $$,
  $$ values (0::bigint) $$,
  'bob cannot read alice review state'
);

select results_eq(
  $$ select count(*) from public.review_log $$,
  $$ values (0::bigint) $$,
  'bob cannot read alice review logs'
);

select results_eq(
  $$ select count(*) from public.word_lookup $$,
  $$ values (0::bigint) $$,
  'bob cannot read alice lookup weight'
);

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
    select '44444444-4444-4444-4444-444444444444', id, 'vocab', 'bob-review', '秘密', 'ひみつ', '秘密'
    from public.deck
    returning lemma
  $$,
  $$ values ('秘密'::text) $$,
  'bob inserts his own card'
);

select throws_ok(
  $$
    insert into public.review_state (
      user_id, card_id, template, state, due, stability, difficulty,
      elapsed_days, scheduled_days, reps, lapses, learning_steps, fsrs_version
    )
    select
      '33333333-3333-3333-3333-333333333333', id, 'recognition', 2, now(), 1, 1,
      0, 1, 1, 0, 0, 'ts-fsrs@5.4.2/FSRS-6'
    from public.card
    where dedupe_key = 'bob-review'
  $$,
  '42501',
  'new row violates row-level security policy for table "review_state"',
  'bob cannot write review state for alice'
);

select lives_ok(
  $$ select public.bump_word_lookup('秘密', 'ひみつ', null) $$,
  'bob can bump his own lookup'
);

reset role;

select set_config(
  'test.bob_card',
  (select id::text from public.card where dedupe_key = 'bob-review'),
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$
    select public.bump_word_lookup(
      '跨人',
      '',
      current_setting('test.bob_card')::uuid
    )
  $$,
  '23503',
  'insert or update on table "word_lookup" violates foreign key constraint "word_lookup_card_same_user"',
  'a lookup cannot point at another user''s card'
);

select ok(
  has_column_privilege('authenticated', 'public.word_lookup', 'card_id', 'UPDATE'),
  'authenticated can update the card link'
);

select throws_ok(
  $$ update public.word_lookup set card_id = current_setting('test.bob_card')::uuid
     where lemma_key = '生物' $$,
  '23503',
  'insert or update on table "word_lookup" violates foreign key constraint "word_lookup_card_same_user"',
  'alice cannot update her lookup to point to bob''s card'
);

select is_empty(
  $$ update public.word_lookup set card_id = null
     where user_id = '44444444-4444-4444-4444-444444444444' returning id $$,
  'alice cannot update bob''s lookup'
);

select lives_ok(
  $$ delete from public.card where dedupe_key = 'alice-review' $$,
  'alice can delete her card'
);

select results_eq(
  $$ select count(*) from public.review_state $$,
  $$ values (0::bigint) $$,
  'deleting a card cascades review state'
);

select results_eq(
  $$ select count(*) from public.review_log $$,
  $$ values (0::bigint) $$,
  'deleting a card cascades review logs'
);

select results_eq(
  $$ select card_id is null from public.word_lookup where lemma_key = '生物' $$,
  $$ values (true) $$,
  'deleting a card clears the lookup link'
);

reset role;

set local role anon;

select throws_ok(
  $$ select id from public.review_state $$,
  '42501',
  'permission denied for table review_state',
  'anon cannot read review state'
);

select throws_ok(
  $$ select public.bump_word_lookup('生物', '', null) $$,
  '42501',
  'permission denied for function bump_word_lookup',
  'anon cannot bump a lookup'
);

select * from finish();
rollback;
