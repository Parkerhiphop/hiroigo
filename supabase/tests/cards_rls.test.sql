-- Cards stay on their owner. anon has no grants. A duplicate dedupe key
-- for the same user is rejected; another user may reuse that key.
begin;

select plan(30);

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
    '11111111-1111-1111-1111-111111111111',
    'authenticated',
    'authenticated',
    'alice-cards@example.com',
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
    '22222222-2222-2222-2222-222222222222',
    'authenticated',
    'authenticated',
    'bob-cards@example.com',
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
  'signup creates one deck per user'
);

select results_eq(
  $$ select count(*) from public.deck where name = '預設牌組' and is_default $$,
  $$ values (2::bigint) $$,
  'each signup deck is the default deck'
);

select has_index(
  'public',
  'card',
  'card_user_dedupe_key',
  'cards have a unique (user_id, dedupe_key) index'
);

select index_is_unique(
  'public',
  'card',
  'card_user_dedupe_key',
  'the dedupe index is unique'
);

select ok(
  has_table_privilege('authenticated', 'public.deck', 'SELECT')
    and has_table_privilege('authenticated', 'public.deck', 'INSERT')
    and has_table_privilege('authenticated', 'public.deck', 'UPDATE')
    and has_table_privilege('authenticated', 'public.deck', 'DELETE'),
  'authenticated can read and write decks'
);
select ok(
  has_table_privilege('authenticated', 'public.card', 'SELECT')
    and has_table_privilege('authenticated', 'public.card', 'INSERT')
    and has_table_privilege('authenticated', 'public.card', 'UPDATE')
    and has_table_privilege('authenticated', 'public.card', 'DELETE'),
  'authenticated can read and write cards'
);
select ok(
  has_table_privilege('authenticated', 'public.card_context', 'SELECT')
    and has_table_privilege('authenticated', 'public.card_context', 'INSERT')
    and has_table_privilege('authenticated', 'public.card_context', 'UPDATE')
    and has_table_privilege('authenticated', 'public.card_context', 'DELETE'),
  'authenticated can read and write card contexts'
);

select ok(
  not has_table_privilege('anon', 'public.deck', 'SELECT')
    and not has_table_privilege('anon', 'public.deck', 'INSERT')
    and not has_table_privilege('anon', 'public.deck', 'UPDATE')
    and not has_table_privilege('anon', 'public.deck', 'DELETE'),
  'anon has no privileges on decks'
);
select ok(
  not has_table_privilege('anon', 'public.card', 'SELECT')
    and not has_table_privilege('anon', 'public.card', 'INSERT')
    and not has_table_privilege('anon', 'public.card', 'UPDATE')
    and not has_table_privilege('anon', 'public.card', 'DELETE'),
  'anon has no privileges on cards'
);
select ok(
  not has_table_privilege('anon', 'public.card_context', 'SELECT')
    and not has_table_privilege('anon', 'public.card_context', 'INSERT')
    and not has_table_privilege('anon', 'public.card_context', 'UPDATE')
    and not has_table_privilege('anon', 'public.card_context', 'DELETE'),
  'anon has no privileges on card contexts'
);

select set_config(
  'test.bob_deck',
  (select id::text from public.deck where user_id = '22222222-2222-2222-2222-222222222222'),
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$ select name from public.deck $$,
  $$ values ('預設牌組'::text) $$,
  'a signed-in user reads only their own deck'
);

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
    select
      '11111111-1111-1111-1111-111111111111',
      id,
      'vocab',
      'alice-card',
      '生物',
      'せいぶつ',
      '生物'
    from public.deck
    returning lemma
  $$,
  $$ values ('生物'::text) $$,
  'a user can insert a card into their own deck'
);

select results_eq(
  $$
    insert into public.card_context (user_id, card_id, snippet)
    select user_id, id, '生物学は面白い。'
    from public.card
    where dedupe_key = 'alice-card'
    returning snippet
  $$,
  $$ values ('生物学は面白い。'::text) $$,
  'a user can attach a context to their own card'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
    select
      '22222222-2222-2222-2222-222222222222',
      id,
      'vocab',
      'bob-card',
      '秘密',
      'ひみつ',
      '秘密'
    from public.deck
    returning lemma
  $$,
  $$ values ('秘密'::text) $$,
  'the other user can insert their own card'
);

select results_eq(
  $$
    insert into public.card_context (user_id, card_id, snippet)
    select user_id, id, 'ボブの例句'
    from public.card
    where dedupe_key = 'bob-card'
    returning snippet
  $$,
  $$ values ('ボブの例句'::text) $$,
  'the other user can attach their own context'
);

reset role;

select set_config(
  'test.bob_card',
  (
    select id::text
    from public.card
    where user_id = '22222222-2222-2222-2222-222222222222'
      and dedupe_key = 'bob-card'
  ),
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);
set local role authenticated;

select is_empty(
  $$ select id from public.card where dedupe_key = 'bob-card' $$,
  'user A cannot read user B''s card'
);

select is_empty(
  $$
    update public.card
    set meaning_zh = 'stolen'
    where dedupe_key = 'bob-card'
    returning id
  $$,
  'user A cannot update user B''s card'
);

select is_empty(
  $$
    delete from public.card
    where dedupe_key = 'bob-card'
    returning id
  $$,
  'user A cannot delete user B''s card'
);

select is_empty(
  $$ select id from public.card_context where snippet = 'ボブの例句' $$,
  'user A cannot read user B''s context'
);

select is_empty(
  $$
    update public.card_context
    set note = 'stolen'
    where snippet = 'ボブの例句'
    returning id
  $$,
  'user A cannot update user B''s context'
);

select is_empty(
  $$
    delete from public.card_context
    where snippet = 'ボブの例句'
    returning id
  $$,
  'user A cannot delete user B''s context'
);

select throws_matching(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading)
    values (
      '11111111-1111-1111-1111-111111111111',
      current_setting('test.bob_deck')::uuid,
      'vocab',
      'cross-deck',
      '跨',
      'またぐ'
    )
  $$,
  'card_deck_same_user',
  'user A cannot create a card in user B''s deck'
);

select throws_matching(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading)
    values (
      '22222222-2222-2222-2222-222222222222',
      current_setting('test.bob_deck')::uuid,
      'vocab',
      'stolen-user',
      '盗',
      'ぬすむ'
    )
  $$,
  'row-level security',
  'user A cannot insert a card owned by user B'
);

select throws_matching(
  $$
    insert into public.card_context (user_id, card_id, snippet)
    values (
      '11111111-1111-1111-1111-111111111111',
      current_setting('test.bob_card')::uuid,
      '不行'
    )
  $$,
  'card_context_card_same_user',
  'user A cannot attach their context to user B''s card'
);

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading)
    select
      '11111111-1111-1111-1111-111111111111',
      id,
      'vocab',
      'dup-key',
      '重複',
      'ちょうふく'
    from public.deck
    returning dedupe_key
  $$,
  $$ values ('dup-key'::text) $$,
  'first insert of a dedupe key succeeds'
);

select throws_matching(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading)
    select
      '11111111-1111-1111-1111-111111111111',
      id,
      'vocab',
      'dup-key',
      '重複',
      'ちょうふく'
    from public.deck
  $$,
  'card_user_dedupe_key',
  'the same user cannot insert a duplicate dedupe key'
);

reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$
    insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading)
    select
      '22222222-2222-2222-2222-222222222222',
      id,
      'vocab',
      'dup-key',
      '重複',
      'ちょうふく'
    from public.deck
    returning dedupe_key
  $$,
  $$ values ('dup-key'::text) $$,
  'a different user can store the same dedupe key'
);

reset role;

set local role anon;

select throws_ok(
  $$ select id from public.card $$,
  '42501',
  'permission denied for table card',
  'anonymous role has no grant on cards'
);

select throws_ok(
  $$ select id from public.deck $$,
  '42501',
  'permission denied for table deck',
  'anonymous role has no grant on decks'
);

select throws_ok(
  $$ select id from public.card_context $$,
  '42501',
  'permission denied for table card_context',
  'anonymous role has no grant on card contexts'
);

select * from finish();
rollback;
