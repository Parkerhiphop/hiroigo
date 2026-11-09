-- audio_clip stays on its owner. anon has no grants. usage_event, when this
-- migration created it, is append-only for the signed-in user.
begin;

select plan(17);

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '33333333-3333-3333-3333-333333333333',
    'authenticated',
    'authenticated',
    'alice-audio@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alice"}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '44444444-4444-4444-4444-444444444444',
    'authenticated',
    'authenticated',
    'bob-audio@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

select ok(
  has_table_privilege('authenticated', 'public.audio_clip', 'SELECT')
    and has_table_privilege('authenticated', 'public.audio_clip', 'INSERT')
    and has_table_privilege('authenticated', 'public.audio_clip', 'UPDATE')
    and has_table_privilege('authenticated', 'public.audio_clip', 'DELETE'),
  'authenticated can read and write audio clips'
);

select ok(
  not has_table_privilege('anon', 'public.audio_clip', 'SELECT')
    and not has_table_privilege('anon', 'public.audio_clip', 'INSERT')
    and not has_table_privilege('anon', 'public.audio_clip', 'UPDATE')
    and not has_table_privilege('anon', 'public.audio_clip', 'DELETE'),
  'anon has no privileges on audio clips'
);

select ok(
  has_table_privilege('authenticated', 'public.usage_event', 'SELECT')
    and has_table_privilege('authenticated', 'public.usage_event', 'INSERT')
    and not has_table_privilege('authenticated', 'public.usage_event', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.usage_event', 'DELETE'),
  'authenticated can append usage events and cannot change them'
);

select ok(
  not has_table_privilege('anon', 'public.usage_event', 'SELECT')
    and not has_table_privilege('anon', 'public.usage_event', 'INSERT'),
  'anon has no privileges on usage events'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, duration_ms, bytes
    )
    values (
      '44444444-4444-4444-4444-444444444444',
      'ボブの音声',
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      '44444444-4444-4444-4444-444444444444/bob.wav',
      100,
      80
    )
    returning voice
  $$,
  $$ values ('Kore'::text) $$,
  'a user can store their own clip'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.audio_clip where text = 'ボブの音声' $$,
  'user A cannot read user B''s clip'
);

select is_empty(
  $$
    update public.audio_clip
    set text = 'stolen'
    where text = 'ボブの音声'
    returning id
  $$,
  'user A cannot update user B''s clip'
);

select is_empty(
  $$
    delete from public.audio_clip
    where text = 'ボブの音声'
    returning id
  $$,
  'user A cannot delete user B''s clip'
);

select throws_matching(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, bytes
    )
    values (
      '44444444-4444-4444-4444-444444444444',
      'stolen',
      'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      '44444444-4444-4444-4444-444444444444/stolen.wav',
      10
    )
  $$,
  'row-level security',
  'user A cannot insert a clip owned by user B'
);

select throws_matching(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, bytes
    )
    values (
      '33333333-3333-3333-3333-333333333333',
      '悪い鍵',
      'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      'someone-else/clip.wav',
      10
    )
  $$,
  'audio_clip_r2_key_owner',
  'the object key has to start with the owner id'
);

select results_eq(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, bytes
    )
    values (
      '33333333-3333-3333-3333-333333333333',
      'こんにちは',
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      '33333333-3333-3333-3333-333333333333/a.wav',
      40
    )
    returning text_hash
  $$,
  $$ values ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'::text) $$,
  'the first clip for a text, voice, and model is stored'
);

select throws_matching(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, bytes
    )
    values (
      '33333333-3333-3333-3333-333333333333',
      'こんにちは',
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      '33333333-3333-3333-3333-333333333333/a-again.wav',
      40
    )
  $$,
  'audio_clip_user_hash_voice_model',
  'the same user cannot store a duplicate text, voice, and model'
);

select results_eq(
  $$
    insert into public.usage_event (user_id, kind, provider, model, input_tokens, est_cost)
    values (
      '33333333-3333-3333-3333-333333333333',
      'tts',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      5,
      0.001
    )
    returning kind
  $$,
  $$ values ('tts'::text) $$,
  'a user can append their own usage event'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.audio_clip (
      user_id, text, text_hash, provider, model, voice, r2_key, bytes
    )
    values (
      '44444444-4444-4444-4444-444444444444',
      'こんにちは',
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'gemini',
      'gemini-3.8-flash-lite-tts',
      'Kore',
      '44444444-4444-4444-4444-444444444444/a.wav',
      40
    )
    returning text_hash
  $$,
  $$ values ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'::text) $$,
  'a different user can store the same text hash'
);

select is_empty(
  $$ select id from public.usage_event where input_tokens = 5 $$,
  'user B cannot read user A''s usage'
);

reset role;

set local role anon;

select throws_ok(
  $$ select id from public.audio_clip $$,
  '42501',
  'permission denied for table audio_clip',
  'anonymous role has no grant on audio clips'
);

select throws_ok(
  $$ select id from public.usage_event $$,
  '42501',
  'permission denied for table usage_event',
  'anonymous role has no grant on usage events'
);

select * from finish();
rollback;
