-- Profiles: one row per auth user.
--
-- `id` is the auth user id. Later user-owned tables use a separate `user_id`
-- column; this table is the exception because the profile *is* the user.
-- Accounts inactive for six months will be deleted in a later slice.
-- `last_active_at` is that signal. S0 writes it only on sign-in.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  settings jsonb not null default '{}'::jsonb,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (
    display_name is null or char_length(display_name) between 1 and 80
  ),
  constraint profiles_settings_is_object check (jsonb_typeof(settings) = 'object')
);

comment on table public.profiles is
  'Per-user profile. id matches auth.users.id.';

comment on column public.profiles.last_active_at is
  'Updated on sign-in. Later used to delete accounts inactive for 6 months.';

comment on column public.profiles.settings is
  'User preferences. Shape is owned by the app; must stay a JSON object.';

alter table public.profiles enable row level security;

-- Default privileges expose new public tables to anon and authenticated.
-- Take that back, then grant only what a signed-in user needs.
revoke all on table public.profiles from anon, authenticated;

grant select on table public.profiles to authenticated;

grant update (display_name, settings, last_active_at)
  on table public.profiles
  to authenticated;

create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert or delete policy. The signup trigger inserts. Deleting the auth
-- user cascades. service_role keeps bypassrls for later maintenance jobs.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
