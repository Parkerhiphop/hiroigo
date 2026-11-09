-- Signup creates a profile, RLS hides every other user's row, and the
-- authenticated / anon privileges are the explicit grants (not a local default).
begin;

select plan(20);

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

select ok(
  has_table_privilege('authenticated', 'public.profiles', 'SELECT'),
  'authenticated has SELECT on profiles'
);
select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'INSERT'),
  'authenticated has no INSERT on profiles'
);
select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'DELETE'),
  'authenticated has no DELETE on profiles'
);
select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE'),
  'authenticated has no TRUNCATE on profiles'
);
select ok(
  has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE'),
  'authenticated can update display_name'
);
select ok(
  has_column_privilege('authenticated', 'public.profiles', 'settings', 'UPDATE'),
  'authenticated can update settings'
);
select ok(
  has_column_privilege('authenticated', 'public.profiles', 'last_active_at', 'UPDATE'),
  'authenticated can update last_active_at'
);
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'id', 'UPDATE'),
  'authenticated cannot update id'
);
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'created_at', 'UPDATE'),
  'authenticated cannot update created_at'
);
select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'updated_at', 'UPDATE'),
  'authenticated cannot update updated_at'
);

select ok(
  not has_table_privilege('anon', 'public.profiles', 'SELECT'),
  'anon has no SELECT on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'INSERT'),
  'anon has no INSERT on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'UPDATE'),
  'anon has no UPDATE on profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles', 'DELETE'),
  'anon has no DELETE on profiles'
);
select ok(
  has_table_privilege('service_role', 'public.profiles', 'SELECT'),
  'service_role keeps table access without auto-expose defaults'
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

select results_eq(
  $$
    update public.profiles
    set display_name = 'Alice Renamed'
    where id = '11111111-1111-1111-1111-111111111111'
    returning display_name
  $$,
  $$ values ('Alice Renamed'::text) $$,
  'a signed-in user can update their own display_name'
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
