-- ============================================================================
-- Migration 17: Append-only audit logs, job heartbeat, and transactional hooks
-- ============================================================================

-- 1. Append-only audit_logs table
create table if not exists public.audit_logs (
  id bigserial primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (btrim(action) <> ''),
  entity text not null check (btrim(entity) <> ''),
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

create index if not exists idx_audit_logs_action_created_at
  on public.audit_logs (action, created_at desc);

create index if not exists idx_audit_logs_entity_id
  on public.audit_logs (entity_id)
  where entity_id is not null;

alter table public.audit_logs enable row level security;

drop policy if exists audit_logs_admin_select on public.audit_logs;
create policy audit_logs_admin_select
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());

revoke all on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated, service_role;

-- 2. SECURITY DEFINER write_audit function
-- Authenticated callers can only record auth.uid() (must be admin).
-- service_role / postgres callers may supply p_actor_id when auth.uid() is null.
create or replace function public.write_audit(
  p_action text,
  p_entity text,
  p_entity_id uuid default null,
  p_before jsonb default null,
  p_after jsonb default null,
  p_actor_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_is_service boolean := (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  );
  v_actor_id uuid;
  v_id bigint;
begin
  if not (v_is_service or public.is_admin()) then
    raise exception 'Admin or service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_action is null or btrim(p_action) = '' or p_entity is null or btrim(p_entity) = '' then
    raise exception 'Audit action and entity are required.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  v_actor_id := coalesce(
    auth.uid(),
    case when v_is_service then p_actor_id else null end
  );

  insert into public.audit_logs (
    actor_id,
    action,
    entity,
    entity_id,
    before,
    after
  )
  values (
    v_actor_id,
    btrim(p_action),
    btrim(p_entity),
    p_entity_id,
    p_before,
    p_after
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.write_audit(text, text, uuid, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.write_audit(text, text, uuid, jsonb, jsonb, uuid) to authenticated, service_role;

-- 3. Job heartbeat table + health check helper
create table if not exists public.job_heartbeat (
  job_name text primary key,
  last_run_at timestamptz not null default now(),
  last_status text not null default 'ok',
  processed_count integer not null default 0
);

alter table public.job_heartbeat enable row level security;

revoke all on public.job_heartbeat from public, anon, authenticated;
grant select, insert, update on public.job_heartbeat to service_role;

create or replace function public.get_finalize_heartbeat_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_last_run timestamptz;
  v_expired_pending integer := 0;
  v_is_stale boolean := false;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  select j.last_run_at
    into v_last_run
  from public.job_heartbeat j
  where j.job_name = 'finalize_all_expired';

  select count(*)::integer
    into v_expired_pending
  from public.attempts a
  where a.submitted_at is null
    and a.deadline_at + public.attempt_grace() <= now();

  v_is_stale := (v_expired_pending > 0)
    and (v_last_run is null or v_last_run < now() - interval '10 minutes');

  return jsonb_build_object(
    'lastRunAt', v_last_run,
    'isStale', v_is_stale,
    'expiredPendingCount', v_expired_pending
  );
end;
$$;

revoke execute on function public.get_finalize_heartbeat_status() from public, anon, authenticated;
grant execute on function public.get_finalize_heartbeat_status() to service_role;

-- 4. Update finalize_all_expired() to record heartbeat
create or replace function public.finalize_all_expired()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_count integer := 0;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Admin or service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  v_count := public._finalize_expired_attempts_internal(null, null);

  insert into public.job_heartbeat (job_name, last_run_at, last_status, processed_count)
  values ('finalize_all_expired', now(), 'ok', v_count)
  on conflict (job_name) do update
    set last_run_at = excluded.last_run_at,
        last_status = excluded.last_status,
        processed_count = excluded.processed_count;

  return v_count;
end;
$$;

revoke execute on function public.finalize_all_expired() from public, anon, authenticated;
grant execute on function public.finalize_all_expired() to service_role;

-- 5. Transactional audit hooks in existing RPCs
create or replace function public.reopen_attempt(
  p_attempt_id uuid,
  p_extra_minutes integer
)
returns public.attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_before public.attempts;
  v_attempt public.attempts;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required to reopen an attempt.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_extra_minutes is null or p_extra_minutes <= 0 then
    raise exception 'Extra minutes must be greater than 0.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  select *
    into v_before
  from public.attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'Attempt not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  update public.attempts
     set submitted_at = null,
         correct_count = null,
         total_questions = null,
         violation_count = 0,
         deadline_at = now() + make_interval(mins => p_extra_minutes)
   where id = p_attempt_id
  returning * into v_attempt;

  perform public.write_audit(
    'attempt.reopen',
    'attempts',
    v_attempt.id,
    jsonb_build_object(
      'exam_id', v_before.exam_id,
      'student_id', v_before.student_id,
      'submitted_at', v_before.submitted_at,
      'correct_count', v_before.correct_count,
      'total_questions', v_before.total_questions,
      'violation_count', v_before.violation_count,
      'deadline_at', v_before.deadline_at
    ),
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'extra_minutes', p_extra_minutes,
      'violation_count', v_attempt.violation_count,
      'deadline_at', v_attempt.deadline_at
    )
  );

  return v_attempt;
end;
$$;

revoke execute on function public.reopen_attempt(uuid, integer) from public, anon;
grant execute on function public.reopen_attempt(uuid, integer) to authenticated, service_role;

create or replace function public.admin_correct_answer_key(
  p_question_id uuid,
  p_new_option text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_question public.questions;
  v_old_option text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_affected integer := 0;
  v_changed integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_new_option is null or p_new_option not in ('A', 'B', 'C', 'D') then
    raise exception 'New correct option must be A, B, C, or D.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  if v_reason = '' then
    raise exception 'A reason for the key correction is required.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  select *
    into v_question
  from public.questions q
  where q.id = p_question_id;

  if not found then
    raise exception 'Question not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  perform 1
  from public.exams e
  where e.id = v_question.exam_id
  for update;

  select qk.correct_option
    into v_old_option
  from public.question_keys qk
  where qk.question_id = p_question_id;

  update public.questions
     set void_policy = null
   where id = p_question_id;

  insert into public.question_keys (question_id, correct_option)
  values (p_question_id, p_new_option)
  on conflict (question_id) do update
    set correct_option = excluded.correct_option;

  select r.attempts_affected, r.results_changed
    into v_affected, v_changed
  from public._regrade_submitted_attempts(v_question.exam_id) r;

  insert into public.key_corrections (
    exam_id,
    question_id,
    action_type,
    old_option,
    new_option,
    reason,
    corrected_by,
    attempts_affected,
    results_changed
  )
  values (
    v_question.exam_id,
    p_question_id,
    'key_change',
    v_old_option,
    p_new_option,
    v_reason,
    v_user_id,
    v_affected,
    v_changed
  );

  perform public.write_audit(
    'question.key_correct',
    'questions',
    p_question_id,
    jsonb_build_object(
      'exam_id', v_question.exam_id,
      'correct_option', v_old_option,
      'void_policy', v_question.void_policy
    ),
    jsonb_build_object(
      'exam_id', v_question.exam_id,
      'correct_option', p_new_option,
      'void_policy', null,
      'reason', v_reason,
      'attempts_affected', v_affected,
      'results_changed', v_changed
    )
  );

  return jsonb_build_object(
    'attempts_affected', v_affected,
    'results_changed', v_changed
  );
end;
$$;

revoke execute on function public.admin_correct_answer_key(uuid, text, text) from public, anon;
grant execute on function public.admin_correct_answer_key(uuid, text, text) to authenticated, service_role;

create or replace function public.admin_void_question(
  p_question_id uuid,
  p_policy text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_question public.questions;
  v_old_option text;
  v_affected integer := 0;
  v_changed integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_policy is null or p_policy not in ('award_all', 'exclude') then
    raise exception 'Void policy must be award_all or exclude.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  select *
    into v_question
  from public.questions q
  where q.id = p_question_id;

  if not found then
    raise exception 'Question not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  perform 1
  from public.exams e
  where e.id = v_question.exam_id
  for update;

  select qk.correct_option
    into v_old_option
  from public.question_keys qk
  where qk.question_id = p_question_id;

  update public.questions
     set void_policy = p_policy
   where id = p_question_id;

  select r.attempts_affected, r.results_changed
    into v_affected, v_changed
  from public._regrade_submitted_attempts(v_question.exam_id) r;

  insert into public.key_corrections (
    exam_id,
    question_id,
    action_type,
    old_option,
    new_option,
    reason,
    corrected_by,
    attempts_affected,
    results_changed
  )
  values (
    v_question.exam_id,
    p_question_id,
    'void_' || p_policy,
    v_old_option,
    null,
    case p_policy
      when 'award_all' then 'Question voided: mark awarded to all students'
      else 'Question voided: excluded from total marks'
    end,
    v_user_id,
    v_affected,
    v_changed
  );

  perform public.write_audit(
    'question.void',
    'questions',
    p_question_id,
    jsonb_build_object(
      'exam_id', v_question.exam_id,
      'void_policy', v_question.void_policy
    ),
    jsonb_build_object(
      'exam_id', v_question.exam_id,
      'void_policy', p_policy,
      'attempts_affected', v_affected,
      'results_changed', v_changed
    )
  );

  return jsonb_build_object(
    'attempts_affected', v_affected,
    'results_changed', v_changed
  );
end;
$$;

revoke execute on function public.admin_void_question(uuid, text) from public, anon;
grant execute on function public.admin_void_question(uuid, text) to authenticated, service_role;

create or replace function public.admin_save_paper_exam(
  p_paper_exam_id uuid,
  p_class_id uuid,
  p_title text,
  p_exam_date date,
  p_max_marks numeric,
  p_entries jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam_id uuid;
  v_before public.paper_exams;
  v_title text := btrim(coalesce(p_title, ''));
  v_entry jsonb;
  v_student_id uuid;
  v_status text;
  v_marks numeric(6,2);
  v_saved_count integer := 0;
  v_removed_count integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_class_id is null or v_title = '' or p_exam_date is null or p_max_marks is null or p_max_marks <= 0 then
    raise exception 'Invalid paper exam details.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  if p_paper_exam_id is null then
    insert into public.paper_exams (class_id, title, exam_date, max_marks)
    values (p_class_id, v_title, p_exam_date, p_max_marks)
    returning id into v_exam_id;
  else
    select *
      into v_before
    from public.paper_exams
    where id = p_paper_exam_id
      and class_id = p_class_id;

    update public.paper_exams
       set title = v_title,
           exam_date = p_exam_date,
           max_marks = p_max_marks
     where id = p_paper_exam_id
       and class_id = p_class_id
    returning id into v_exam_id;

    if v_exam_id is null then
      raise exception 'Paper exam not found.'
        using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
    end if;
  end if;

  for v_entry in
    select value
    from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb))
  loop
    v_student_id := (v_entry->>'student_id')::uuid;
    v_status := lower(coalesce(v_entry->>'status', 'present'));

    if v_status = 'remove' then
      delete from public.paper_marks
       where paper_exam_id = v_exam_id
         and student_id = v_student_id;
      v_removed_count := v_removed_count + 1;
      continue;
    end if;

    if not exists (
      select 1
      from public.enrollments e
      where e.class_id = p_class_id
        and e.student_id = v_student_id
    ) then
      raise exception 'Student is not enrolled in this class.'
        using errcode = 'P0001', detail = 'NOT_ENROLLED';
    end if;

    if v_status = 'absent' then
      v_marks := null;
    elsif v_status = 'present' then
      v_marks := (v_entry->>'marks')::numeric(6,2);
    else
      raise exception 'Invalid paper mark status.'
        using errcode = 'P0001', detail = 'INVALID_OPTION';
    end if;

    insert into public.paper_marks (
      paper_exam_id,
      student_id,
      class_id,
      title,
      exam_date,
      status,
      marks
    )
    values (
      v_exam_id,
      v_student_id,
      p_class_id,
      v_title,
      p_exam_date,
      v_status,
      v_marks
    )
    on conflict (paper_exam_id, student_id) do update
      set class_id = excluded.class_id,
          title = excluded.title,
          exam_date = excluded.exam_date,
          status = excluded.status,
          marks = excluded.marks;

    v_saved_count := v_saved_count + 1;
  end loop;

  perform public.write_audit(
    case when p_paper_exam_id is null then 'paper_exam.create' else 'paper_exam.update' end,
    'paper_exams',
    v_exam_id,
    case when p_paper_exam_id is null then null else jsonb_build_object(
      'title', v_before.title,
      'exam_date', v_before.exam_date,
      'max_marks', v_before.max_marks
    ) end,
    jsonb_build_object(
      'class_id', p_class_id,
      'title', v_title,
      'exam_date', p_exam_date,
      'max_marks', p_max_marks,
      'saved_count', v_saved_count,
      'removed_count', v_removed_count
    )
  );

  return v_exam_id;
end;
$$;

revoke execute on function public.admin_save_paper_exam(uuid, uuid, text, date, numeric, jsonb) from public, anon;
grant execute on function public.admin_save_paper_exam(uuid, uuid, text, date, numeric, jsonb) to authenticated, service_role;

create or replace function public.admin_delete_paper_exam(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before public.paper_exams;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  delete from public.paper_exams
   where id = p_id
  returning * into v_before;

  if found then
    perform public.write_audit(
      'paper_exam.delete',
      'paper_exams',
      v_before.id,
      jsonb_build_object(
        'class_id', v_before.class_id,
        'title', v_before.title,
        'exam_date', v_before.exam_date,
        'max_marks', v_before.max_marks
      ),
      null
    );
  end if;
end;
$$;

revoke execute on function public.admin_delete_paper_exam(uuid) from public, anon;
grant execute on function public.admin_delete_paper_exam(uuid) to authenticated, service_role;

create or replace function public.admin_delete_exam(p_exam_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'Exam not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_exam.is_published or exists (select 1 from public.attempts a where a.exam_id = p_exam_id) then
    raise exception 'Only draft exams with no attempts can be deleted.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  delete from public.exams
   where id = p_exam_id;

  perform public.write_audit(
    'exam.delete',
    'exams',
    v_exam.id,
    jsonb_build_object(
      'class_id', v_exam.class_id,
      'title', v_exam.title,
      'opens_at', v_exam.opens_at,
      'closes_at', v_exam.closes_at,
      'duration_minutes', v_exam.duration_minutes
    ),
    null
  );
end;
$$;

revoke execute on function public.admin_delete_exam(uuid) from public, anon;
grant execute on function public.admin_delete_exam(uuid) to authenticated, service_role;
