-- ============================================================================
-- Migration 18: Real-Time Exam Monitor (Realtime Publication + Admin RPCs)
-- ============================================================================

-- 1. Enable Supabase Realtime on public.attempts (RLS limits rows per subscriber)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'attempts'
    ) then
      alter publication supabase_realtime add table public.attempts;
    end if;
  end if;
end
$$;

-- 2. Admin-only RPC: live progress snapshot for an exam
create or replace function public.admin_exam_progress(p_exam_id uuid)
returns table (
  student_id uuid,
  full_name text,
  student_code text,
  attempt_id uuid,
  status text,
  answered_count integer,
  total_questions integer,
  deadline_at timestamptz,
  submitted_at timestamptz,
  violation_count integer,
  last_activity_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_class_id uuid;
  v_total integer := 0;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  select e.class_id
    into v_class_id
  from public.exams e
  where e.id = p_exam_id;

  if not found then
    raise exception 'Exam not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  select count(*)::integer
    into v_total
  from public.questions q
  where q.exam_id = p_exam_id
    and q.void_policy is distinct from 'exclude';

  return query
  with enrolled_students as (
    select
      p.id as student_id,
      p.full_name,
      p.student_code
    from public.enrollments en
    join public.profiles p
      on p.id = en.student_id
    where en.class_id = v_class_id
      and p.role = 'student'
  ),
  answer_stats as (
    select
      aa.attempt_id,
      count(*)::integer as answered_count,
      max(aa.saved_at) as last_answer_at
    from public.attempt_answers aa
    join public.attempts a
      on a.id = aa.attempt_id
    where a.exam_id = p_exam_id
    group by aa.attempt_id
  ),
  violation_stats as (
    select
      av.attempt_id,
      max(av.occurred_at) as last_violation_at
    from public.attempt_violations av
    join public.attempts a
      on a.id = av.attempt_id
    where a.exam_id = p_exam_id
    group by av.attempt_id
  )
  select
    es.student_id,
    es.full_name,
    es.student_code,
    a.id as attempt_id,
    case
      when a.id is null then 'not_started'
      when a.submitted_at is not null then 'submitted'
      else 'in_progress'
    end as status,
    coalesce(ast.answered_count, 0) as answered_count,
    coalesce(a.total_questions, v_total) as total_questions,
    a.deadline_at,
    a.submitted_at,
    coalesce(a.violation_count, 0) as violation_count,
    case
      when a.id is null then null
      else greatest(
        a.started_at,
        coalesce(ast.last_answer_at, a.started_at),
        coalesce(vs.last_violation_at, a.started_at),
        coalesce(a.submitted_at, a.started_at)
      )
    end as last_activity_at
  from enrolled_students es
  left join public.attempts a
    on a.exam_id = p_exam_id
   and a.student_id = es.student_id
  left join answer_stats ast
    on ast.attempt_id = a.id
  left join violation_stats vs
    on vs.attempt_id = a.id
  order by
    case
      when a.id is not null and a.submitted_at is null then 0
      when a.id is null then 1
      else 2
    end,
    es.student_code asc nulls last,
    es.full_name asc;
end;
$$;

revoke execute on function public.admin_exam_progress(uuid) from public, anon;
grant execute on function public.admin_exam_progress(uuid) to authenticated, service_role;

-- 3. Admin-only RPC: extend an in-progress attempt's deadline + audit
create or replace function public.admin_extend_attempt(
  p_attempt_id uuid,
  p_minutes integer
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
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_minutes is null or p_minutes < 1 or p_minutes > 180 then
    raise exception 'Extension minutes must be between 1 and 180.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  select *
    into v_before
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found then
    raise exception 'Attempt not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_before.submitted_at is not null then
    raise exception 'Cannot extend a submitted attempt. Use Reopen attempt instead.'
      using errcode = 'P0001', detail = 'ATTEMPT_SUBMITTED';
  end if;

  update public.attempts
     set deadline_at = greatest(deadline_at, now()) + make_interval(mins => p_minutes)
   where id = p_attempt_id
  returning * into v_attempt;

  perform public.write_audit(
    'attempt.extend',
    'attempts',
    v_attempt.id,
    jsonb_build_object(
      'exam_id', v_before.exam_id,
      'student_id', v_before.student_id,
      'deadline_at', v_before.deadline_at
    ),
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'added_minutes', p_minutes,
      'deadline_at', v_attempt.deadline_at
    )
  );

  return v_attempt;
end;
$$;

revoke execute on function public.admin_extend_attempt(uuid, integer) from public, anon;
grant execute on function public.admin_extend_attempt(uuid, integer) to authenticated, service_role;

-- 4. Admin-only RPC: force-submit an in-progress attempt + audit
create or replace function public.admin_force_submit_attempt(
  p_attempt_id uuid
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
  v_total integer := 0;
  v_correct integer := 0;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  select *
    into v_before
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found then
    raise exception 'Attempt not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_before.submitted_at is not null then
    return v_before;
  end if;

  select count(*)::integer
    into v_total
  from public.questions q
  where q.exam_id = v_before.exam_id
    and q.void_policy is distinct from 'exclude';

  select count(*)::integer
    into v_correct
  from public.questions q
  left join public.question_keys qk
    on qk.question_id = q.id
  left join public.attempt_answers aa
    on aa.attempt_id = v_before.id
   and aa.question_id = q.id
  where q.exam_id = v_before.exam_id
    and q.void_policy is distinct from 'exclude'
    and (
      q.void_policy = 'award_all'
      or (q.void_policy is null and aa.selected_option = qk.correct_option)
    );

  update public.attempts
     set correct_count = v_correct,
         total_questions = v_total,
         submitted_at = now()
   where id = v_before.id
  returning * into v_attempt;

  perform public.write_audit(
    'attempt.force_submit',
    'attempts',
    v_attempt.id,
    jsonb_build_object(
      'exam_id', v_before.exam_id,
      'student_id', v_before.student_id,
      'deadline_at', v_before.deadline_at,
      'submitted_at', null
    ),
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'correct_count', v_attempt.correct_count,
      'total_questions', v_attempt.total_questions,
      'submitted_at', v_attempt.submitted_at
    )
  );

  return v_attempt;
end;
$$;

revoke execute on function public.admin_force_submit_attempt(uuid) from public, anon;
grant execute on function public.admin_force_submit_attempt(uuid) to authenticated, service_role;
