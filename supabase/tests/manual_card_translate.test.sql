-- R1.6: manual cards reuse save_dictionary_card with no dictionary entry, and
-- usage_event accepts Google Translate rows.
begin;
select plan(8);

insert into auth.users (id, email, raw_app_meta_data)
values ('51000000-0000-4000-8000-000000000001', 'manual-card-test@example.com', '{"provider":"email"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000001', true);

select results_eq(
  $$select duplicate from public.save_dictionary_card(
    null, 'vocab:推し活:おしかつ', '推し活', 'おしかつ',
    '追星活動', '週末は推し活で忙しい。', '週末忙著追星。', '推し活', 'おしかつ'
  )$$,
  $$values (false)$$, 'a manual card saves without a dictionary entry'
);
select is(
  (select dict_entry_id from public.card where dedupe_key = 'vocab:推し活:おしかつ'),
  null, 'the manual card has no dictionary entry'
);
select is(
  (select translation from public.card_context c join public.card k on k.id = c.card_id
    where k.dedupe_key = 'vocab:推し活:おしかつ'),
  '週末忙著追星。', 'the example and its translation are stored'
);
select is(
  (select w.lookup_count from public.word_lookup w join public.card k on k.id = w.card_id
    where k.dedupe_key = 'vocab:推し活:おしかつ'),
  1, 'the manual card starts with one lookup'
);
select results_eq(
  $$select duplicate from public.save_dictionary_card(
    null, 'vocab:推し活:おしかつ', '推し活', 'おしかつ',
    '追星', '', '', '推し活', 'おしかつ'
  )$$,
  $$values (true)$$, 'the same writing and reading is a duplicate'
);

select lives_ok(
  $$insert into public.usage_event (user_id, kind, provider, model, input_tokens, est_cost)
    values ('51000000-0000-4000-8000-000000000001', 'translate', 'google_translate', 'nmt-v2', 35, 0.0007)$$,
  'usage_event accepts a Google Translate row'
);
select throws_ok(
  $$insert into public.usage_event (user_id, kind, provider, model)
    values ('51000000-0000-4000-8000-000000000001', 'dictionary', 'gemini', 'm')$$,
  '23514', null, 'unknown kinds are still rejected'
);
select throws_ok(
  $$insert into public.usage_event (user_id, kind, provider, model)
    values ('51000000-0000-4000-8000-000000000001', 'translate', 'deepl', 'm')$$,
  '23514', null, 'unknown providers are still rejected'
);

select * from finish();
rollback;
