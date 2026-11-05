-- Explicit grants for cloud projects that do not auto-expose new tables.
-- Safe to re-run: privileges are revoked, then granted again.
-- anon receives nothing. authenticated can read its rows and update only
-- the columns the app writes. The signup trigger is security definer, so
-- it does not need an INSERT grant.

revoke all on table public.profiles from public, anon, authenticated;

grant select on table public.profiles to authenticated;

grant update (display_name, settings, last_active_at)
  on table public.profiles
  to authenticated;

grant all on table public.profiles to service_role;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
