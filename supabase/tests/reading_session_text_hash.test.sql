-- text_hash is filled by the trigger, unique per user, and still behind RLS.
begin;

select plan(11);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '12121212-1212-1212-1212-121212121212',
    'authenticated', 'authenticated', 'alice-hash@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '13131313-1313-1313-1313-131313131313',
    'authenticated', 'authenticated', 'bob-hash@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(), now(), '', '', '', ''
  );

select has_column(
  'public',
  'reading_session',
  'text_hash',
  'reading sessions store a text hash'
);

select col_not_null(
  'public',
  'reading_session',
  'text_hash',
  'text_hash is required'
);

select index_is_unique(
  'public',
  'reading_session',
  'reading_session_user_text_hash_idx',
  'one passage hash per user'
);

select ok(
  (
    select relrowsecurity from pg_class
    where oid = 'public.reading_session'::regclass
  ),
  'reading_session still has row level security'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"12121212-1212-1212-1212-121212121212","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '12121212-1212-1212-1212-121212121212',
      '朝の挨拶',
      'おはようございます。',
      char_length('おはようございます。')
    )
    returning text_hash
  $$,
  $$ values ('bc4e77e6407e004b7c8b2f83de56da665396ef3fa2d64a5a518fd7a82fdcab61'::text) $$,
  'the trigger stores the sha256 of the passage'
);

select results_eq(
  $$
    update public.reading_session
    set title = '只改標題'
    where text = 'おはようございます。'
    returning text_hash
  $$,
  $$ values ('bc4e77e6407e004b7c8b2f83de56da665396ef3fa2d64a5a518fd7a82fdcab61'::text) $$,
  'renaming does not change the passage hash'
);

select throws_matching(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '12121212-1212-1212-1212-121212121212',
      '重複',
      'おはようございます。',
      char_length('おはようございます。')
    )
  $$,
  'reading_session_user_text_hash_idx',
  'the same user cannot store the same passage twice'
);

select results_eq(
  $$
    update public.reading_session
    set text = 'こんにちは。', char_count = char_length('こんにちは。')
    where title = '只改標題'
    returning text_hash
  $$,
  $$ values ('439e44a82b28f76c2661e4e65537f0f3963df49beaed16276f0938471f86a7d2'::text) $$,
  'editing the passage replaces the hash'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"13131313-1313-1313-1313-131313131313","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '13131313-1313-1313-1313-131313131313',
      'Bob 的問候',
      'おはようございます。',
      char_length('おはようございます。')
    )
    returning title
  $$,
  $$ values ('Bob 的問候'::text) $$,
  'another user can store the same passage'
);

select is_empty(
  $$
    select text_hash
    from public.reading_session
    where user_id = '12121212-1212-1212-1212-121212121212'
  $$,
  'user B cannot read user A''s passage hash'
);

select is_empty(
  $$
    update public.reading_session
    set text = 'stolen', char_count = char_length('stolen')
    where user_id = '12121212-1212-1212-1212-121212121212'
    returning id
  $$,
  'user B cannot change user A''s passage'
);

select * from finish();
rollback;
