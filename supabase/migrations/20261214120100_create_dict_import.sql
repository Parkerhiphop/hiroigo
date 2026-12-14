create table public.dict_import (
  version text primary key,
  sha256 text not null,
  entry_count integer not null,
  imported_at timestamptz not null default now()
);

alter table public.dict_import enable row level security;
revoke all on table public.dict_import from public, anon, authenticated;
grant all on table public.dict_import to service_role;
