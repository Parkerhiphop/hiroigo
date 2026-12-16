begin;

select plan(4);

insert into auth.users (id, email)
values ('04fa09d2-eae9-4014-aa29-778d56899d20', 'translate-kinds@example.com');

select set_config(
  'request.jwt.claims',
  '{"sub":"04fa09d2-eae9-4014-aa29-778d56899d20","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$ insert into public.source (user_id, kind, raw_input, ai_output)
     values (auth.uid(), 'translate', '他走了', '{}'::jsonb) $$,
  'source accepts translate'
);

select throws_matching(
  $$ insert into public.source (user_id, kind, raw_input, ai_output)
     values (auth.uid(), 'unknown', '他走了', '{}'::jsonb) $$,
  'source_kind_valid',
  'source rejects unknown kinds'
);

select lives_ok(
  $$ insert into public.usage_event (user_id, kind, provider, model, input_tokens, output_tokens, est_cost)
     values (auth.uid(), 'translate', 'fake', 'fake', 0, 0, 0) $$,
  'usage_event accepts translate'
);

select throws_matching(
  $$ insert into public.usage_event (user_id, kind, provider, model, input_tokens, output_tokens, est_cost)
     values (auth.uid(), 'unknown', 'fake', 'fake', 0, 0, 0) $$,
  'usage_event_kind_valid',
  'usage_event rejects unknown kinds'
);

select * from finish();
rollback;
