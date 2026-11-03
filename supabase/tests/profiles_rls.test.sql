-- Signup creates a profile, and RLS hides every other user's row.
begin;

select plan(4);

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
    'alice@example.com',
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
    'bob@example.com',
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
  $$ select display_name from public.profiles order by display_name $$,
  $$ values ('Alice'::text), ('Bob'::text) $$,
  'signup trigger creates one profile per auth user'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$ select display_name from public.profiles $$,
  $$ values ('Alice'::text) $$,
  'a signed-in user can read only their own profile'
);

select is_empty(
  $$
    update public.profiles
    set display_name = 'Stolen'
    where id = '22222222-2222-2222-2222-222222222222'
    returning id
  $$,
  'a signed-in user cannot update another profile'
);

set local role anon;

select throws_ok(
  $$ select id from public.profiles $$,
  '42501',
  'permission denied for table profiles',
  'anonymous role has no grant on profiles'
);

select * from finish();
rollback;
