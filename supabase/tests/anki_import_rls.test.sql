begin;
select plan(17);

insert into auth.users (id, email)
values ('11111111-1111-1111-1111-111111111111', 'anki-a@example.com'),
       ('22222222-2222-2222-2222-222222222222', 'anki-b@example.com');

insert into public.import_batch (id, user_id, filename)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'a.apkg'),
       ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'b.apkg');

insert into public.import_error (user_id, batch_id, anki_note_id, reason)
select user_id, id, 1, 'required' from public.import_batch;

insert into public.card (user_id, deck_id, type, text, dedupe_key)
select user_id, id, 'sentence', '例文', 'fixture' from public.deck where is_default;

insert into public.anki_import_note (user_id, anki_guid, anki_note_id, card_id, batch_id)
select card.user_id, 'same-guid', 1, card.id, batch.id
from public.card join public.import_batch batch using (user_id);

select throws_ok(
  $$ insert into public.anki_import_note select * from public.anki_import_note limit 1 $$,
  '23505', null, 'a GUID is unique per user'
);

insert into public.audio_clip (id, user_id, text, text_hash, provider, model, voice, r2_key, bytes)
values ('cccccccc-cccc-cccc-cccc-cccccccccccc', '22222222-2222-2222-2222-222222222222',
  '例文', repeat('a', 64), 'anki', 'anki-import', repeat('a', 64), '22222222-2222-2222-2222-222222222222/a.mp3', 1);

select throws_ok(
  $$ update public.audio_clip set r2_key = 'other/a.mp3' $$,
  '23514', null, 'Anki audio requires the user key prefix'
);
select throws_ok(
  $$ update public.card set audio_clip_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  '23503', null, 'cards cannot reference another user audio clip'
);
select throws_ok(
  $$ insert into public.card_context (user_id, card_id, snippet, audio_clip_id)
     select user_id, id, '例文', 'cccccccc-cccc-cccc-cccc-cccccccccccc'
     from public.card where user_id = '11111111-1111-1111-1111-111111111111' $$,
  '23503', null, 'contexts cannot reference another user audio clip'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select is((select count(*) from public.import_batch), 1::bigint, 'batches are isolated');
select is((select count(*) from public.import_error), 1::bigint, 'errors are isolated');
select is((select count(*) from public.anki_import_note), 1::bigint, 'checkpoints are isolated');
select throws_ok($$ insert into public.import_error select * from public.import_error $$, '42501', null, 'cannot insert errors');
select throws_ok($$ update public.import_error set reason = 'fixture' $$, '42501', null, 'cannot update errors');
select throws_ok($$ delete from public.import_error $$, '42501', null, 'cannot delete errors');
select throws_ok($$ insert into public.anki_import_note select * from public.anki_import_note $$, '42501', null, 'cannot insert checkpoints');
select throws_ok($$ update public.anki_import_note set anki_guid = 'fixture' $$, '42501', null, 'cannot update checkpoints');
select throws_ok($$ delete from public.anki_import_note $$, '42501', null, 'cannot delete checkpoints');
select ok(not has_function_privilege('public.apply_anki_import_chunk(uuid, uuid, integer, jsonb, boolean)', 'EXECUTE'), 'import function is service-role only');

set local role anon;
select throws_ok($$ select * from public.import_batch $$, '42501', null, 'anon cannot read batches');
select throws_ok($$ select * from public.import_error $$, '42501', null, 'anon cannot read errors');
select throws_ok($$ select * from public.anki_import_note $$, '42501', null, 'anon cannot read checkpoints');

select * from finish();
rollback;
