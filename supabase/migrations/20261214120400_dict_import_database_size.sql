create function public.dict_import_database_size()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.pg_database_size(pg_catalog.current_database());
$$;

revoke all on function public.dict_import_database_size() from public, anon, authenticated;
grant execute on function public.dict_import_database_size() to service_role;
