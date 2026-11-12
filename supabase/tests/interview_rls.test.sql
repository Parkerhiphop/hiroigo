-- Interview questions and answer versions stay on their owner.
-- Making a version current clears the previous current row for that language.
begin;

select plan(26);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '55555555-5555-5555-5555-555555555555',
    'authenticated', 'authenticated', 'alice-interview@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '66666666-6666-6666-6666-666666666666',
    'authenticated', 'authenticated', 'bob-interview@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(), now(), '', '', '', ''
  );

select ok(
  has_table_privilege('authenticated', 'public.interview_question', 'SELECT')
    and has_table_privilege('authenticated', 'public.interview_question', 'INSERT')
    and has_table_privilege('authenticated', 'public.interview_question', 'UPDATE')
    and has_table_privilege('authenticated', 'public.interview_question', 'DELETE'),
  'authenticated can read and write interview questions'
);

select ok(
  not has_table_privilege('anon', 'public.interview_question', 'SELECT')
    and not has_table_privilege('anon', 'public.interview_question', 'INSERT'),
  'anon has no privileges on interview questions'
);

select ok(
  has_table_privilege('authenticated', 'public.interview_answer_version', 'SELECT')
    and has_table_privilege('authenticated', 'public.interview_answer_version', 'INSERT')
    and has_table_privilege('authenticated', 'public.interview_answer_version', 'UPDATE')
    and has_table_privilege('authenticated', 'public.interview_answer_version', 'DELETE'),
  'authenticated can read and write answer versions'
);

select ok(
  not has_table_privilege('anon', 'public.interview_answer_version', 'SELECT')
    and not has_table_privilege('anon', 'public.interview_answer_version', 'INSERT'),
  'anon has no privileges on answer versions'
);

select ok(
  (
    select relrowsecurity from pg_class
    where oid = 'public.interview_question'::regclass
  ),
  'interview_question has row level security'
);

select ok(
  (
    select relrowsecurity from pg_class
    where oid = 'public.interview_answer_version'::regclass
  ),
  'interview_answer_version has row level security'
);

select ok(
  exists (
    select 1 from pg_indexes
    where indexname = 'interview_answer_one_current'
  ),
  'one current version is indexed per question and language'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.interview_question (user_id, category, text_ja, text_zh)
    values (
      '55555555-5555-5555-5555-555555555555',
      '學經歷與就活問答',
      '自己紹介をお願いします',
      '請簡單自我介紹'
    )
    returning text_ja
  $$,
  $$ values ('自己紹介をお願いします'::text) $$,
  'a user can insert their own question'
);

select results_eq(
  $$
    insert into public.interview_answer_version (
      question_id, user_id, lang, script, note, is_current, created_by
    )
    select id, user_id, 'ja', '最初の話', '現行版', true, 'import'
    from public.interview_question
    where text_ja = '自己紹介をお願いします'
    returning script
  $$,
  $$ values ('最初の話'::text) $$,
  'the first script can be current'
);

select results_eq(
  $$
    insert into public.interview_answer_version (
      question_id, user_id, lang, script, note, is_current, created_by
    )
    select id, user_id, 'ja', '二番目の話', 'AI 修正', true, 'ai'
    from public.interview_question
    where text_ja = '自己紹介をお願いします'
    returning script
  $$,
  $$ values ('二番目の話'::text) $$,
  'a newer current script is saved'
);

select results_eq(
  $$
    select script
    from public.interview_answer_version
    where lang = 'ja' and is_current
  $$,
  $$ values ('二番目の話'::text) $$,
  'exactly one Japanese version stays current'
);

select results_eq(
  $$
    insert into public.interview_answer_version (
      question_id, user_id, lang, script, is_current, created_by
    )
    select id, user_id, 'en', 'Hello', true, 'manual'
    from public.interview_question
    where text_ja = '自己紹介をお願いします'
    returning lang
  $$,
  $$ values ('en'::text) $$,
  'English can have its own current version'
);

select results_eq(
  $$
    select count(*)::bigint
    from public.interview_answer_version
    where is_current
  $$,
  $$ values (2::bigint) $$,
  'Japanese and English each keep one current version'
);

select lives_ok(
  $$
    insert into public.interview_answer_version (
      question_id, user_id, lang, script, note, is_current, created_by
    )
    select id, user_id, 'ja', '古い話', 'v2', false, 'import'
    from public.interview_question
    where text_ja = '自己紹介をお願いします'
  $$,
  'an older version can be stored without becoming current'
);

select results_eq(
  $$
    update public.interview_answer_version
    set is_current = true
    where script = '最初の話'
    returning script
  $$,
  $$ values ('最初の話'::text) $$,
  'restoring an older version succeeds'
);

select results_eq(
  $$
    select script
    from public.interview_answer_version
    where lang = 'ja' and is_current
  $$,
  $$ values ('最初の話'::text) $$,
  'restore leaves exactly that Japanese version current'
);

select results_eq(
  $$
    insert into public.source (user_id, kind, raw_input, ai_output)
    values (
      '55555555-5555-5555-5555-555555555555',
      'interview',
      '請自我介紹',
      '{"result":{"scriptJa":"はじめまして。"}}'::jsonb
    )
    returning kind
  $$,
  $$ values ('interview'::text) $$,
  'interview rewrites can be stored as a source'
);

select throws_matching(
  $$
    insert into public.source (user_id, kind, raw_input, ai_output)
    values (
      '55555555-5555-5555-5555-555555555555',
      'nope',
      'x',
      '{"result":{}}'::jsonb
    )
  $$,
  'source_kind_valid',
  'an unknown source kind is rejected'
);

select results_eq(
  $$
    insert into public.usage_event (user_id, kind, provider, model)
    values
      (
        '55555555-5555-5555-5555-555555555555',
        'interview_rewrite',
        'fake',
        'fake'
      ),
      (
        '55555555-5555-5555-5555-555555555555',
        'transcribe',
        'gemini',
        'gemini-3.5-flash-lite'
      )
    returning kind
  $$,
  $$ values ('interview_rewrite'::text), ('transcribe'::text) $$,
  'rewrite and transcription usage can be appended'
);

select throws_matching(
  $$
    insert into public.usage_event (user_id, kind, provider, model)
    values (
      '55555555-5555-5555-5555-555555555555',
      'shadow',
      'fake',
      'fake'
    )
  $$,
  'usage_event_kind_valid',
  'an unknown usage kind is rejected'
);

reset role;

select set_config(
  'test.question',
  (
    select id::text from public.interview_question
    where text_ja = '自己紹介をお願いします'
  ),
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.interview_question $$,
  'user B cannot read user A''s questions'
);

select is_empty(
  $$
    update public.interview_question
    set text_zh = 'stolen'
    returning id
  $$,
  'user B cannot update user A''s questions'
);

select throws_matching(
  $$
    insert into public.interview_question (user_id, category, text_ja)
    values (
      '55555555-5555-5555-5555-555555555555',
      '學經歷與就活問答',
      '盗んだ質問'
    )
  $$,
  'row-level security',
  'user B cannot insert a question owned by user A'
);

select throws_matching(
  $$
    insert into public.interview_answer_version (
      question_id, user_id, lang, script, created_by, is_current
    )
    values (
      current_setting('test.question')::uuid,
      '66666666-6666-6666-6666-666666666666',
      'ja',
      '盗んだ話',
      'manual',
      false
    )
  $$,
  'interview_answer_question_same_user',
  'a version cannot point at another user''s question'
);

reset role;
set local role anon;

select throws_ok(
  $$ select id from public.interview_question $$,
  '42501',
  'permission denied for table interview_question',
  'anonymous role has no grant on questions'
);

select throws_ok(
  $$ select id from public.interview_answer_version $$,
  '42501',
  'permission denied for table interview_answer_version',
  'anonymous role has no grant on versions'
);

select * from finish();
rollback;
