-- AI source rows and the usage ledger stay on their owner.
-- anon has no grants. usage_event cannot be updated or deleted.
begin;

select plan(27);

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
    'alice-ai@example.com',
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
    'bob-ai@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bob"}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

select results_eq(
  $$ select count(*) from public.deck $$,
  $$ values (2::bigint) $$,
  'signup still creates one deck per user'
);

select ok(
  has_table_privilege('authenticated', 'public.source', 'SELECT')
    and has_table_privilege('authenticated', 'public.source', 'INSERT')
    and has_table_privilege('authenticated', 'public.source', 'UPDATE')
    and has_table_privilege('authenticated', 'public.source', 'DELETE'),
  'authenticated can read and write sources'
);

select ok(
  not has_table_privilege('anon', 'public.source', 'SELECT')
    and not has_table_privilege('anon', 'public.source', 'INSERT'),
  'anon has no privileges on sources'
);

select ok(
  has_table_privilege('authenticated', 'public.usage_event', 'SELECT')
    and has_table_privilege('authenticated', 'public.usage_event', 'INSERT')
    and not has_table_privilege('authenticated', 'public.usage_event', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.usage_event', 'DELETE'),
  'usage events are append-only for authenticated'
);

select ok(
  not has_table_privilege('anon', 'public.usage_event', 'SELECT')
    and not has_table_privilege('anon', 'public.usage_event', 'INSERT'),
  'anon has no privileges on usage events'
);

select has_column('public', 'card', 'source_id', 'cards can point at a source');
select has_column(
  'public',
  'card_context',
  'source_id',
  'card contexts keep the reserved source column'
);

select ok(
  exists (
    select 1
    from pg_constraint
    where conname = 'card_source_same_user'
      and contype = 'f'
  ),
  'a card source must belong to the same user'
);

select ok(
  exists (
    select 1
    from pg_constraint
    where conname = 'card_context_source_same_user'
      and contype = 'f'
  ),
  'a context source must belong to the same user'
);

select ok(
  (
    select relrowsecurity
    from pg_class
    where oid = 'public.source'::regclass
  ),
  'source has row level security'
);

select ok(
  (
    select relrowsecurity
    from pg_class
    where oid = 'public.usage_event'::regclass
  ),
  'usage_event has row level security'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.source (user_id, kind, raw_input, ai_output)
    values (
      '33333333-3333-3333-3333-333333333333',
      'analyze',
      '生物',
      '{"result":{"summaryZh":"生物"}}'::jsonb
    )
    returning kind
  $$,
  $$ values ('analyze'::text) $$,
  'a user can store their own analysis'
);

select results_eq(
  $$
    insert into public.usage_event (user_id, kind, provider, model, input_tokens, output_tokens, est_cost)
    values (
      '33333333-3333-3333-3333-333333333333',
      'analyze',
      'gemini',
      'gemini-3.5-flash-lite',
      10,
      20,
      0.00001000
    )
    returning provider
  $$,
  $$ values ('gemini'::text) $$,
  'a user can append their own usage event'
);

select throws_ok(
  $$ update public.usage_event set model = 'stolen' returning id $$,
  '42501',
  'permission denied for table usage_event',
  'a user cannot update the usage ledger'
);

select throws_ok(
  $$ delete from public.usage_event returning id $$,
  '42501',
  'permission denied for table usage_event',
  'a user cannot delete the usage ledger'
);

select results_eq(
  $$
    insert into public.card (
      user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh, source_id
    )
    select
      '33333333-3333-3333-3333-333333333333',
      deck.id,
      'vocab',
      'ai-vocab',
      '生物',
      'せいぶつ',
      '生物',
      source.id
    from public.deck
    cross join public.source
    where source.raw_input = '生物'
    returning lemma
  $$,
  $$ values ('生物'::text) $$,
  'a user can link a saved card to their source'
);

select results_eq(
  $$
    insert into public.card_context (user_id, card_id, source_id, snippet)
    select card.user_id, card.id, card.source_id, '生物学は面白い。'
    from public.card
    where card.dedupe_key = 'ai-vocab'
    returning snippet
  $$,
  $$ values ('生物学は面白い。'::text) $$,
  'a user can link an example to the same source'
);

reset role;

select set_config(
  'test.alice_source',
  (
    select id::text
    from public.source
    where user_id = '33333333-3333-3333-3333-333333333333'
      and raw_input = '生物'
  ),
  true
);

select set_config(
  'test.bob_deck',
  (select id::text from public.deck where user_id = '44444444-4444-4444-4444-444444444444'),
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.source where raw_input = '生物' $$,
  'user B cannot read user A''s analysis'
);

select is_empty(
  $$ select id from public.usage_event where model = 'gemini-3.5-flash-lite' $$,
  'user B cannot read user A''s usage'
);

select is_empty(
  $$
    update public.source
    set raw_input = 'stolen'
    where raw_input = '生物'
    returning id
  $$,
  'user B cannot update user A''s analysis'
);

select is_empty(
  $$
    delete from public.source
    where raw_input = '生物'
    returning id
  $$,
  'user B cannot delete user A''s analysis'
);

select throws_matching(
  $$
    insert into public.source (user_id, kind, raw_input, ai_output)
    values (
      '33333333-3333-3333-3333-333333333333',
      'analyze',
      '盜',
      '{"result":{}}'::jsonb
    )
  $$,
  'row-level security',
  'user B cannot insert an analysis owned by user A'
);

select throws_matching(
  $$
    insert into public.card (
      user_id, deck_id, type, dedupe_key, lemma, reading, source_id
    )
    values (
      '44444444-4444-4444-4444-444444444444',
      current_setting('test.bob_deck')::uuid,
      'vocab',
      'stolen-source',
      '盗',
      'ぬすむ',
      current_setting('test.alice_source')::uuid
    )
  $$,
  'card_source_same_user',
  'user B cannot point a card at user A''s source'
);

select results_eq(
  $$
    insert into public.source (user_id, kind, raw_input, ai_output)
    values (
      '44444444-4444-4444-4444-444444444444',
      'analyze',
      '秘密',
      '{"result":{"summaryZh":"秘密"}}'::jsonb
    )
    returning raw_input
  $$,
  $$ values ('秘密'::text) $$,
  'user B can store their own analysis'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.source where raw_input = '秘密' $$,
  'user A cannot read user B''s analysis'
);

reset role;

set local role anon;

select throws_ok(
  $$ select id from public.source $$,
  '42501',
  'permission denied for table source',
  'anonymous role has no grant on sources'
);

select throws_ok(
  $$ select id from public.usage_event $$,
  '42501',
  'permission denied for table usage_event',
  'anonymous role has no grant on usage events'
);

select * from finish();
rollback;
