-- ============================================================================
-- Migration 08: Exam Lockdown Violation Counter
-- Tracks fullscreen exits, tab/app switches, and screenshot/devtools attempts
-- on public.attempts and exposes a student-safe RPC to increment it.
-- ============================================================================

alter table public.attempts
  add column if not exists violation_count integer not null default 0
  check (violation_count >= 0);

create or replace function public.record_attempt_violation(
  p_attempt_id uuid,
  p_reason text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts;
  v_new_count integer;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can record attempt violations.';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.';
  end if;

  if v_attempt.submitted_at is not null or now() >= v_attempt.deadline_at then
    return v_attempt.violation_count;
  end if;

  update public.attempts
     set violation_count = violation_count + 1
   where id = p_attempt_id
  returning violation_count into v_new_count;

  return v_new_count;
end;
$$;

revoke execute on function public.record_attempt_violation(uuid, text) from public, anon;
grant execute on function public.record_attempt_violation(uuid, text) to authenticated, service_role;
