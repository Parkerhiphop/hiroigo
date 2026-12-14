begin;
select plan(15);

select ok((select relrowsecurity from pg_class where oid = 'public.dict_entry'::regclass), 'dictionary RLS is enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.dict_import'::regclass), 'import log RLS is enabled');
select ok(has_table_privilege('authenticated', 'public.dict_entry', 'SELECT'), 'authenticated can read the dictionary');
select ok(not has_table_privilege('authenticated', 'public.dict_entry', 'INSERT'), 'authenticated cannot insert entries');
select ok(not has_table_privilege('authenticated', 'public.dict_entry', 'UPDATE'), 'authenticated cannot update entries');
select ok(not has_table_privilege('authenticated', 'public.dict_entry', 'DELETE'), 'authenticated cannot delete entries');
select ok(not has_table_privilege('anon', 'public.dict_entry', 'SELECT'), 'anon cannot read the dictionary');
select ok(not has_table_privilege('authenticated', 'public.dict_import', 'SELECT'), 'authenticated cannot read the import log');

insert into public.dict_entry (id, jmdict_seq, kana, senses)
values ('50000000-0000-4000-8000-000000000001', 999999991, array['そんたく'], '[{"pos":["n"],"gloss":["surmise"]}]');
select throws_ok(
  $$insert into public.dict_entry (jmdict_seq, kana, senses)
    values (999999991, array['そんたく'], '[{"pos":["n"],"gloss":["surmise"]}]')$$,
  '23505', null, 'sequence numbers are unique'
);

insert into auth.users (id, email, raw_app_meta_data)
values ('50000000-0000-4000-8000-000000000002', 'dictionary-test@example.com', '{"provider":"email"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000002', true);
select is((select count(*) from public.dict_entry where jmdict_seq = 999999991), 1::bigint, 'the read policy exposes dictionary rows');
select results_eq(
  $$select duplicate from public.save_dictionary_card(
    '50000000-0000-4000-8000-000000000001', 'vocab:忖度:そんたく', '忖度', 'そんたく',
    '揣測', '意向を忖度した。', '揣測了意向。', '忖度', 'そんたく'
  )$$,
  $$values (false)$$, 'card, example and lookup can be created together'
);
select results_eq(
  $$select duplicate from public.save_dictionary_card(
    '50000000-0000-4000-8000-000000000001', 'vocab:忖測:そんたく', '忖測', 'そんたく',
    '揣測', '意向を忖度した。', '揣測了意向。', '忖測', 'そんたく'
  )$$,
  $$values (true)$$, 'an alternate writing reuses the linked card'
);
select results_eq(
  $$select lookup_count from public.word_lookup where lemma_key = '忖度'$$,
  $$values (1)$$, 'only creation records a lookup'
);
select results_eq(
  $$select snippet from public.card_context$$,
  $$values ('意向を忖度した。'::text)$$, 'the example is saved exactly once'
);
reset role;

delete from public.dict_entry where jmdict_seq = 999999991;
select results_eq(
  $$select dict_entry_id from public.card where user_id = '50000000-0000-4000-8000-000000000002'$$,
  $$values (null::uuid)$$, 'deleting an entry clears the link and preserves the card'
);
select * from finish();
rollback;
