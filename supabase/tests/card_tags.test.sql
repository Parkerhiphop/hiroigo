-- R5: JLPT level from tags, the tag limit, and bulk tag edits that stay on
-- the caller's own cards.
begin;

select plan(17);

insert into auth.users (
  instance_id, id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '55555555-5555-5555-5555-555555555551',
    'authenticated', 'authenticated', 'alice-tags@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '55555555-5555-5555-5555-555555555552',
    'authenticated', 'authenticated', 'bob-tags@example.com',
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), '', '', '', ''
  );

insert into public.card (id, user_id, deck_id, type, dedupe_key, lemma, reading, tags)
select v.id::uuid, d.user_id, d.id, 'vocab', v.key, v.lemma, 'よみ', v.tags::text[]
from public.deck d
join (values
  ('a0000000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555551', 'k1', '一', '{anki,單字書::N2}'),
  ('a0000000-0000-4000-8000-000000000002', '55555555-5555-5555-5555-555555555551', 'k2', '二', '{anki,藍寶書日語文法::藍寶書文法N3,單字書::N1}'),
  ('a0000000-0000-4000-8000-000000000003', '55555555-5555-5555-5555-555555555551', 'k3', '三', '{}'),
  ('a0000000-0000-4000-8000-000000000004', '55555555-5555-5555-5555-555555555552', 'k4', '四', '{}')
) as v(id, owner, key, lemma, tags) on d.user_id = v.owner::uuid and d.is_default;

select is(public.jlpt_level_from_tags('{anki,單字書::N2}'), 2::smallint, 'a deck tag gives its level');
select is(public.jlpt_level_from_tags('{x,y}'), null::smallint, 'no level without an N tag');
select is(public.jlpt_level_from_tags('{N10}'), null::smallint, 'N10 is not a level');

select results_eq(
  $$select jlpt_level from public.card where user_id = '55555555-5555-5555-5555-555555555551' order by dedupe_key$$,
  $$values (2::smallint), (1::smallint), (null::smallint)$$,
  'insert fills the hardest level from tags'
);

select throws_ok(
  $$update public.card set jlpt_level = 6 where dedupe_key = 'k3'$$,
  '23514', null, 'levels stay within 1-5'
);

update public.card set jlpt_level = null where dedupe_key = 'k1';
update public.card set tags = tags || '{again}'::text[] where dedupe_key = 'k1';
select is(
  (select jlpt_level from public.card where dedupe_key = 'k1'),
  null::smallint,
  'a level cleared by hand stays cleared when tags change'
);

select throws_ok(
  $$update public.card set tags = (select array_agg('t' || g) from generate_series(1, 21) g) where dedupe_key = 'k3'$$,
  '23514', null, 'a card holds at most 20 tags'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"55555555-5555-5555-5555-555555555551","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  public.card_tags_apply(
    '{a0000000-0000-4000-8000-000000000001,a0000000-0000-4000-8000-000000000003,a0000000-0000-4000-8000-000000000004}',
    '{" 面試 ",面試}', '{}'
  ),
  2,
  'only the caller''s two cards change'
);
select is(
  (select tags from public.card where id = 'a0000000-0000-4000-8000-000000000003'),
  '{面試}'::text[],
  'tags are trimmed and not duplicated'
);
select is(
  public.card_tags_apply('{a0000000-0000-4000-8000-000000000003}', '{面試}', '{}'),
  1,
  'adding an existing tag is harmless'
);
select is(
  (select tags from public.card where id = 'a0000000-0000-4000-8000-000000000003'),
  '{面試}'::text[],
  'still one copy'
);
select is(
  (select tags from public.card where id = 'a0000000-0000-4000-8000-000000000001'),
  '{anki,單字書::N2,again,面試}'::text[],
  'existing tags keep their order'
);
select is(
  public.card_tags_apply('{a0000000-0000-4000-8000-000000000001}', '{}', '{again}'),
  1,
  'removing a tag updates the card'
);
select is(
  (select tags from public.card where id = 'a0000000-0000-4000-8000-000000000001'),
  '{anki,單字書::N2,面試}'::text[],
  'the removed tag is gone'
);
select throws_ok(
  $$select public.card_tags_apply('{a0000000-0000-4000-8000-000000000003}', array[repeat('長', 41)], '{}')$$,
  '22023', null, 'a 41-character tag is refused'
);
select results_eq(
  $$select tag, card_count, due_count from public.card_tag_summary(now()) where tag = '面試'$$,
  $$values ('面試'::text, 2, 0)$$,
  'tag summary counts the caller''s cards'
);

reset role;
select is(
  (select tags from public.card where id = 'a0000000-0000-4000-8000-000000000004'),
  '{}'::text[],
  'another user''s card is untouched'
);

select * from finish();
rollback;
