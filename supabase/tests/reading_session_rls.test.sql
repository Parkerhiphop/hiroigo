-- Reading history stays on the person who pressed play.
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
    '77777777-7777-7777-7777-777777777777',
    'authenticated', 'authenticated', 'alice-read@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '88888888-8888-8888-8888-888888888888',
    'authenticated', 'authenticated', 'bob-read@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(), now(), '', '', '', ''
  );

select ok(
  has_table_privilege('authenticated', 'public.reading_session', 'SELECT')
    and has_table_privilege('authenticated', 'public.reading_session', 'INSERT')
    and has_table_privilege('authenticated', 'public.reading_session', 'UPDATE')
    and has_table_privilege('authenticated', 'public.reading_session', 'DELETE'),
  'authenticated can read and write reading sessions'
);

select ok(
  not has_table_privilege('anon', 'public.reading_session', 'SELECT')
    and not has_table_privilege('anon', 'public.reading_session', 'INSERT'),
  'anon has no privileges on reading sessions'
);

select ok(
  (
    select relrowsecurity from pg_class
    where oid = 'public.reading_session'::regclass
  ),
  'reading_session has row level security'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '77777777-7777-7777-7777-777777777777',
      'おはようございます。',
      'おはようございます。',
      char_length('おはようございます。')
    )
    returning title
  $$,
  $$ values ('おはようございます。'::text) $$,
  'a user can save a passage they started'
);

select results_eq(
  $$
    update public.reading_session
    set title = '朝の挨拶'
    where title = 'おはようございます。'
    returning title
  $$,
  $$ values ('朝の挨拶'::text) $$,
  'a user can rename their passage'
);

select throws_matching(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '77777777-7777-7777-7777-777777777777',
      '短い',
      'こんにちは',
      1
    )
  $$,
  'reading_session_char_count_matches',
  'the stored character count has to match the text'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.reading_session $$,
  'user B cannot read user A''s passages'
);

select is_empty(
  $$
    update public.reading_session
    set title = 'stolen'
    returning id
  $$,
  'user B cannot rename user A''s passages'
);

select is_empty(
  $$
    delete from public.reading_session
    returning id
  $$,
  'user B cannot delete user A''s passages'
);

select throws_matching(
  $$
    insert into public.reading_session (user_id, title, text, char_count)
    values (
      '77777777-7777-7777-7777-777777777777',
      '盗',
      '盗',
      1
    )
  $$,
  'row-level security',
  'user B cannot insert a passage owned by user A'
);

reset role;
set local role anon;

select throws_ok(
  $$ select id from public.reading_session $$,
  '42501',
  'permission denied for table reading_session',
  'anonymous role has no grant on reading sessions'
);

select * from finish();
rollback;
