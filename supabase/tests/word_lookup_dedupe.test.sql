begin;

select plan(8);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values (
  '00000000-0000-0000-0000-000000000000',
  'f548698b-49e8-4611-9811-1ecd9a77441e',
  'authenticated', 'authenticated', 'lookup-dedupe@example.com',
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Lookup Dedupe"}'::jsonb,
  now(), now(), '', '', '', ''
);

select set_config(
  'request.jwt.claims',
  '{"sub":"f548698b-49e8-4611-9811-1ecd9a77441e","role":"authenticated"}',
  true
);
set local role authenticated;

insert into public.card (user_id, deck_id, type, dedupe_key, lemma, reading, meaning_zh)
select user_id, id, 'vocab', 'lookup-dedupe', '同じ', 'おなじ', '相同'
from public.deck;

select results_eq(
  $$
    select lookup_count, last_looked_up_at, last_counted_at
    from public.bump_word_lookup('同じ')
  $$,
  $$ values (1, now(), now()) $$,
  'the first lookup initializes both timestamps'
);

select results_eq(
  $$ select lookup_count, last_looked_up_at from public.bump_word_lookup('同じ') $$,
  $$ values (1, now()) $$,
  'an immediate second lookup preserves the count'
);

select results_eq(
  $$
    select lookup_count, card_id
    from public.bump_word_lookup(
      '同じ', '', (select id from public.card where dedupe_key = 'lookup-dedupe')
    )
  $$,
  $$ select 1, id from public.card where dedupe_key = 'lookup-dedupe' $$,
  'a lookup within the window can attach an owned card without incrementing'
);

select results_eq(
  $$ select lookup_count from public.bump_word_lookup('同じ', p_kind => 'grammar') $$,
  $$ values (1) $$,
  'the first grammar lookup starts at 1 while the vocab lookup is in its window'
);

select results_eq(
  $$ select lookup_count from public.bump_word_lookup('諦める') $$,
  $$ values (1) $$,
  'a different lemma starts at 1'
);

reset role;
update public.word_lookup
set last_counted_at = now() - interval '4 minutes 59 seconds',
    last_looked_up_at = now() - interval '1 minute'
where user_id = 'f548698b-49e8-4611-9811-1ecd9a77441e'
  and kind = 'vocab' and lemma_key = '同じ' and reading_key = '';
set local role authenticated;

select results_eq(
  $$
    select lookup_count, last_looked_up_at, last_counted_at
    from public.bump_word_lookup('同じ')
  $$,
  $$ values (1, now(), now() - interval '4 minutes 59 seconds') $$,
  'at 4 minutes 59 seconds the lookup advances recency and keeps the count and window start'
);

select results_eq(
  $$
    select last_looked_up_at from public.word_lookup
    where kind = 'vocab' and lemma_key = '同じ' and reading_key = ''
  $$,
  $$ values (now()) $$,
  'lookup history sees the refreshed timestamp within the window'
);

reset role;
update public.word_lookup
set last_counted_at = now() - interval '5 minutes',
    last_looked_up_at = now() - interval '1 minute'
where user_id = 'f548698b-49e8-4611-9811-1ecd9a77441e'
  and kind = 'vocab' and lemma_key = '同じ' and reading_key = '';
set local role authenticated;

select results_eq(
  $$
    select lookup_count, last_looked_up_at, last_counted_at
    from public.bump_word_lookup('同じ')
  $$,
  $$ values (2, now(), now()) $$,
  'at exactly 5 minutes the count increments and both timestamps advance'
);

select * from finish();
rollback;
