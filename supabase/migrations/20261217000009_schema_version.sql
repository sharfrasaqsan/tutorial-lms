-- ============================================================================
-- Migration 09: Schema Version Metadata & Health Check Helper
-- Convention: each migration increments schema_meta('schema_version') to
-- match its 2-digit migration series number (for example, '9' for 000009),
-- and src/lib/constants.ts (EXPECTED_SCHEMA_VERSION) must match this value.
-- ============================================================================

create table if not exists public.schema_meta (
  key text primary key,
  value text not null
);

alter table public.schema_meta enable row level security;

revoke all on table public.schema_meta from public, anon, authenticated;
grant all on table public.schema_meta to service_role;

insert into public.schema_meta (key, value)
values ('schema_version', '9')
on conflict (key) do update
  set value = excluded.value;

create or replace function public.get_schema_version()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.value
  from public.schema_meta m
  where m.key = 'schema_version';
$$;

revoke execute on function public.get_schema_version() from public, anon, authenticated;
grant execute on function public.get_schema_version() to service_role;
