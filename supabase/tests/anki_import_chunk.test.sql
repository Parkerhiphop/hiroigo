begin;
select plan(13);

insert into auth.users (id, email)
values ('11111111-1111-1111-1111-111111111111', 'anki-chunk@example.com');

insert into public.import_batch (id, user_id, filename, counts)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111',
        'fixture.apkg', '{"total": 4, "processed": 0, "revlog": 7}');

insert into public.card (user_id, deck_id, type, lemma, reading, meaning_zh, dedupe_key)
select user_id, id, 'vocab', '試験', 'しけん', '考試', 'test-key'
from public.deck where user_id = '11111111-1111-1111-1111-111111111111' and is_default;

create temporary table import_input (notes jsonb);
insert into import_input values ($json$[
  {
    "id": 1, "guid": "first", "headline": "試験",
    "card": {"type": "vocab", "lemma": "試験", "reading": "しけん", "meaning_zh": "replacement", "dedupe_key": "test-key", "tags": ["anki"]},
    "clips": [{"hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "text": "試験", "extension": "mp3", "bytes": 42}],
    "audio": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "contexts": [{"snippet": "試験を受ける。", "audio": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],
    "issues": []
  },
  {
    "id": 2, "guid": "second", "headline": "合格",
    "card": {"type": "vocab", "lemma": "合格", "reading": "ごうかく", "dedupe_key": "pass-key", "tags": ["anki"]},
    "clips": [{"hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "text": "合格", "extension": "mp3", "bytes": 42}],
    "audio": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "contexts": [],
    "issues": [{"reason": "audio_missing", "detail": "example.mp3"}]
  }
]$json$);

select is(
  (select public.apply_anki_import_chunk(
    '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0, notes, false
  ) from import_input),
  '{"total":4,"processed":2,"revlog":7,"new":1,"merged":1,"failed":0,"skipped":0,"audioFiles":1}'::jsonb,
  'chunk saves counts, one card, and one shared clip'
);
select is((select status from public.import_batch), 'running', 'partial progress is visible');
select is((select meaning_zh from public.card where dedupe_key = 'test-key'), '考試', 'merge keeps existing content');
select is((select count(*) from public.card where audio_clip_id is not null), 2::bigint, 'both cards link to the shared audio');
select is((select count(*) from public.card_context where audio_clip_id is not null), 1::bigint, 'context also links to audio');

select is(
  (select public.apply_anki_import_chunk(
    '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0, notes, false
  ) from import_input)->>'processed',
  '2', 'retrying the committed offset does not write it again'
);
select is((select count(*) from public.card_context), 1::bigint, 'retry writes no duplicate context');
select is((select count(*) from public.audio_clip), 1::bigint, 'retry writes no duplicate audio');

select is(public.apply_anki_import_chunk(
  '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2,
  '[{"id":3,"guid":"first"},{"id":4,"guid":"failure","issues":[{"reason":"reading_unresolved"}]}]', true
)->>'failed', '1', 'resume skips a completed GUID and records remaining failures');
select is((select status from public.import_batch), 'partial', 'batch finishes with warnings and errors');
select is((select count(*) from public.review_state), 0::bigint, 'import leaves both cards new');
select is((select count(*) from public.review_log), 0::bigint, 'import does not replay or copy review logs');

delete from public.audio_clip;
select is((select count(*) from public.card_context where audio_clip_id is null), 1::bigint, 'clip deletion keeps the context and clears its link');

select * from finish();
rollback;
