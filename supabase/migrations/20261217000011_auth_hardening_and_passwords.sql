-- ============================================================================
-- Migration 11: Custom Access Token Hook, Persistent Login Rate Limiting,
-- and Student Password Lifecycle (must_change_password & Session Revocation)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Profiles: must_change_password column + guarded clear RPC
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.student_code is distinct from old.student_code
     or new.is_active is distinct from old.is_active
     or new.must_change_password is distinct from old.must_change_password then
    raise exception 'Non-admin users cannot modify privileged profile columns.';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_profile_privileged_columns() from public, anon, authenticated;

create or replace function public.clear_must_change_password()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  update public.profiles
     set must_change_password = false
   where id = v_user_id;
end;
$$;

revoke execute on function public.clear_must_change_password() from public, anon;
grant execute on function public.clear_must_change_password() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Service-role-only session revocation for admin password resets
-- ----------------------------------------------------------------------------
create or replace function public.revoke_user_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_user_id is null then
    return;
  end if;

  delete from auth.refresh_tokens
   where user_id = p_user_id::text;

  delete from auth.sessions
   where user_id = p_user_id;
end;
$$;

revoke execute on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 3. Custom Access Token Hook (adds user_role and is_active claims to JWT)
--    Enable in Supabase Dashboard -> Authentication -> Hooks -> Customize Access Token
-- ----------------------------------------------------------------------------
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_role text;
  v_is_active boolean;
  v_claims jsonb;
begin
  v_user_id := nullif(event->>'user_id', '')::uuid;
  v_claims := coalesce(event->'claims', '{}'::jsonb);

  if v_user_id is not null then
    select p.role, p.is_active
      into v_role, v_is_active
    from public.profiles p
    where p.id = v_user_id;

    if found then
      v_claims := jsonb_set(v_claims, '{user_role}', to_jsonb(v_role), true);
      v_claims := jsonb_set(v_claims, '{is_active}', to_jsonb(v_is_active), true);
    end if;
  end if;

  return jsonb_set(event, '{claims}', v_claims, true);
end;
$$;

grant usage on schema public to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin, service_role;

-- ----------------------------------------------------------------------------
-- 4. Persistent login rate limiting (service_role only)
-- ----------------------------------------------------------------------------
create table if not exists public.login_attempts (
  id bigserial primary key,
  identifier text not null,
  ip inet,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_login_attempts_identifier_created
  on public.login_attempts (identifier, created_at desc);

create index if not exists idx_login_attempts_ip_created
  on public.login_attempts (ip, created_at desc);

alter table public.login_attempts enable row level security;

revoke all on table public.login_attempts from public, anon, authenticated;
grant all on table public.login_attempts to service_role;
grant usage, select on sequence public.login_attempts_id_seq to service_role;

create or replace function public.check_login_allowed(
  p_identifier text,
  p_ip inet
)
returns table (
  allowed boolean,
  retry_after_seconds integer,
  requires_challenge boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_window interval := interval '15 minutes';
  v_cutoff timestamptz := now() - v_window;
  v_last_success timestamptz;
  v_id_cutoff timestamptz;
  v_id_failures integer := 0;
  v_id_latest timestamptz;
  v_ip_failures integer := 0;
  v_ip_latest timestamptz;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  -- Ignore identifier failures that occurred before the most recent success
  select max(la.created_at)
    into v_last_success
  from public.login_attempts la
  where la.identifier = p_identifier
    and la.succeeded = true
    and la.created_at >= v_cutoff;

  v_id_cutoff := greatest(v_cutoff, coalesce(v_last_success, v_cutoff));

  select count(*)::integer, max(la.created_at)
    into v_id_failures, v_id_latest
  from public.login_attempts la
  where la.identifier = p_identifier
    and la.succeeded = false
    and la.created_at > v_id_cutoff;

  if p_ip is not null then
    select count(*)::integer, max(la.created_at)
      into v_ip_failures, v_ip_latest
    from public.login_attempts la
    where la.ip = p_ip
      and la.succeeded = false
      and la.created_at >= v_cutoff;
  end if;

  -- Global IP abuse cap: >= 30 failures in 15 minutes
  if p_ip is not null and v_ip_failures >= 30 then
    return query select
      false,
      greatest(1, ceil(extract(epoch from ((v_ip_latest + v_window) - now())))::integer),
      false;
    return;
  end if;

  -- Lock out identifier + IP pair when both hit >= 5 failures in 15 minutes
  if v_id_failures >= 5 and (p_ip is null or v_ip_failures >= 5) then
    return query select
      false,
      greatest(1, ceil(extract(epoch from ((v_id_latest + v_window) - now())))::integer),
      false;
    return;
  end if;

  -- Identifier threshold hit from a low-failure IP: require challenge instead of hard block
  if v_id_failures >= 5 then
    return query select true, 0, true;
    return;
  end if;

  return query select true, 0, false;
end;
$$;

revoke execute on function public.check_login_allowed(text, inet) from public, anon, authenticated;
grant execute on function public.check_login_allowed(text, inet) to service_role;

create or replace function public.record_login_result(
  p_identifier text,
  p_ip inet,
  p_succeeded boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  insert into public.login_attempts (identifier, ip, succeeded)
  values (p_identifier, p_ip, p_succeeded);

  if p_succeeded then
    delete from public.login_attempts
     where identifier = p_identifier
       and succeeded = false;
  end if;
end;
$$;

revoke execute on function public.record_login_result(text, inet, boolean) from public, anon, authenticated;
grant execute on function public.record_login_result(text, inet, boolean) to service_role;

-- Optional pg_cron daily cleanup of login_attempts older than 7 days
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (
      select 1 from cron.job where jobname = 'cleanup-old-login-attempts'
    ) then
      perform cron.schedule(
        'cleanup-old-login-attempts',
        '0 3 * * *',
        'delete from public.login_attempts where created_at < now() - interval ''7 days'';'
      );
    end if;
  end if;
end
$$;
