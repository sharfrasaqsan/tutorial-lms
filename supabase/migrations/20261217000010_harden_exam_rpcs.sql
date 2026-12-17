-- ============================================================================
-- Migration 10: Harden Exam RPCs, Grace Constant, Scheduled Finalization,
-- Violation History, Server Time Helper, and Structured Error Codes
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Single grace-window constant & server_now() helper
-- ----------------------------------------------------------------------------
create or replace function public.attempt_grace()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '10 seconds';
$$;

revoke execute on function public.attempt_grace() from public, anon;
grant execute on function public.attempt_grace() to authenticated, service_role;

create or replace function public.server_now()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$
  select now();
$$;

revoke execute on function public.server_now() from public, anon;
grant execute on function public.server_now() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Violation history table (admin SELECT only; written via RPC)
-- ----------------------------------------------------------------------------
create table if not exists public.attempt_violations (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  kind text not null check (
    kind in (
      'fullscreen_exit',
      'tab_switch',
      'window_blur',
      'screenshot_key',
      'devtools_shortcut',
      'other'
    )
  ),
  duration_ms integer,
  occurred_at timestamptz not null default now()
);

create index if not exists idx_attempt_violations_attempt_id
  on public.attempt_violations (attempt_id);

alter table public.attempt_violations enable row level security;

revoke all on table public.attempt_violations from public, anon;
grant select on table public.attempt_violations to authenticated;
grant all on table public.attempt_violations to service_role;

drop policy if exists attempt_violations_admin_select on public.attempt_violations;
create policy attempt_violations_admin_select
  on public.attempt_violations
  for select
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. Shared internal expired-attempt finalizer (single scoring implementation)
-- ----------------------------------------------------------------------------
create or replace function public._finalize_expired_attempts_internal(
  p_exam_id uuid default null,
  p_student_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_finalized integer := 0;
  v_student_finalized integer := 0;
begin
  with expired as (
    select a.id, a.exam_id, a.student_id
    from public.attempts a
    where (p_exam_id is null or a.exam_id = p_exam_id)
      and a.submitted_at is null
      and (a.deadline_at + public.attempt_grace()) <= now()
    for update of a skip locked
  ),
  exam_totals as (
    select
      q.exam_id,
      count(*)::integer as total_questions
    from public.questions q
    where q.exam_id in (select distinct ex.exam_id from expired ex)
    group by q.exam_id
  ),
  scored as (
    select
      ex.id,
      ex.student_id,
      coalesce(et.total_questions, 0) as total_questions,
      count(qk.question_id)::integer as correct_cnt
    from expired ex
    left join exam_totals et
      on et.exam_id = ex.exam_id
    left join public.attempt_answers aa
      on aa.attempt_id = ex.id
    left join public.questions q
      on q.id = aa.question_id
     and q.exam_id = ex.exam_id
    left join public.question_keys qk
      on qk.question_id = q.id
     and qk.correct_option = aa.selected_option
    group by ex.id, ex.student_id, et.total_questions
  ),
  updated as (
    update public.attempts target
       set correct_count = s.correct_cnt,
           total_questions = s.total_questions,
           submitted_at = now()
      from scored s
     where target.id = s.id
    returning target.student_id
  )
  select
    count(*)::integer,
    count(*) filter (where student_id = p_student_id)::integer
  into v_total_finalized, v_student_finalized
  from updated;

  if p_student_id is not null then
    return coalesce(v_student_finalized, 0);
  end if;

  return coalesce(v_total_finalized, 0);
end;
$$;

revoke execute on function public._finalize_expired_attempts_internal(uuid, uuid) from public, anon, authenticated;
grant execute on function public._finalize_expired_attempts_internal(uuid, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 4. Scheduled finalization across all exams (service_role / postgres only)
-- ----------------------------------------------------------------------------
create or replace function public.finalize_all_expired()
returns integer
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
    raise exception 'Admin or service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  return public._finalize_expired_attempts_internal(null, null);
end;
$$;

revoke execute on function public.finalize_all_expired() from public, anon, authenticated;
grant execute on function public.finalize_all_expired() to service_role;

-- ----------------------------------------------------------------------------
-- 5. Hardened Exam RPCs with structured P0001 + detail error codes
-- ----------------------------------------------------------------------------
create or replace function public.start_attempt(p_exam_id uuid)
returns public.attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_exam public.exams;
  v_attempt public.attempts;
  v_deadline timestamptz;
  v_seed integer;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can start an exam attempt.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  if p_exam_id is null then
    raise exception 'Exam ID is required.'
      using errcode = 'P0001', detail = 'EXAM_NOT_PUBLISHED';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_exam_id::text), hashtext(v_user_id::text));

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id;

  if not found or not v_exam.is_published then
    raise exception 'Exam not found or is not published.'
      using errcode = 'P0001', detail = 'EXAM_NOT_PUBLISHED';
  end if;

  if not exists (
    select 1
    from public.enrollments en
    where en.class_id = v_exam.class_id
      and en.student_id = v_user_id
  ) then
    raise exception 'You are not enrolled in the class for this exam.'
      using errcode = 'P0001', detail = 'NOT_ENROLLED';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.exam_id = p_exam_id
    and a.student_id = v_user_id
  for update;

  if found then
    if v_attempt.submitted_at is not null then
      raise exception 'You have already submitted this exam.'
        using errcode = 'P0001', detail = 'ATTEMPT_SUBMITTED';
    end if;

    if now() >= v_attempt.deadline_at then
      raise exception 'Your exam attempt has expired.'
        using errcode = 'P0001', detail = 'ATTEMPT_EXPIRED';
    end if;

    return v_attempt;
  end if;

  if now() < v_exam.opens_at then
    raise exception 'This exam has not opened yet.'
      using errcode = 'P0001', detail = 'EXAM_NOT_OPEN';
  end if;

  if now() >= v_exam.closes_at then
    raise exception 'This exam has already closed.'
      using errcode = 'P0001', detail = 'EXAM_CLOSED';
  end if;

  if not exists (
    select 1
    from public.questions q
    where q.exam_id = p_exam_id
  ) then
    raise exception 'This exam has no questions configured yet.'
      using errcode = 'P0001', detail = 'NO_QUESTIONS';
  end if;

  v_deadline := least(
    now() + make_interval(mins => v_exam.duration_minutes),
    v_exam.closes_at
  );
  v_seed := (floor(random() * 2147483646)::integer + 1);

  insert into public.attempts (
    exam_id,
    student_id,
    started_at,
    deadline_at,
    shuffle_seed
  )
  values (
    p_exam_id,
    v_user_id,
    now(),
    v_deadline,
    v_seed
  )
  returning * into v_attempt;

  return v_attempt;
end;
$$;

revoke execute on function public.start_attempt(uuid) from public, anon;
grant execute on function public.start_attempt(uuid) to authenticated, service_role;

create or replace function public.get_attempt_questions(p_attempt_id uuid)
returns table (
  display_order integer,
  question_id uuid,
  question_text text,
  option_a text,
  option_b text,
  option_c text,
  option_d text,
  selected_option text,
  deadline_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can access exam questions.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_attempt.submitted_at is not null then
    raise exception 'This attempt has already been submitted.'
      using errcode = 'P0001', detail = 'ATTEMPT_SUBMITTED';
  end if;

  if now() >= v_attempt.deadline_at then
    raise exception 'The time limit for this attempt has expired.'
      using errcode = 'P0001', detail = 'ATTEMPT_EXPIRED';
  end if;

  return query
  select
    (row_number() over (
      order by md5(v_attempt.shuffle_seed::text || ':' || q.id::text), q.position, q.id
    ))::integer as display_order,
    q.id as question_id,
    q.question_text,
    q.option_a,
    q.option_b,
    q.option_c,
    q.option_d,
    aa.selected_option,
    v_attempt.deadline_at
  from public.questions q
  left join public.attempt_answers aa
    on aa.attempt_id = v_attempt.id
   and aa.question_id = q.id
  where q.exam_id = v_attempt.exam_id
  order by md5(v_attempt.shuffle_seed::text || ':' || q.id::text), q.position, q.id;
end;
$$;

revoke execute on function public.get_attempt_questions(uuid) from public, anon;
grant execute on function public.get_attempt_questions(uuid) to authenticated, service_role;

create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_option text
)
returns public.attempt_answers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts;
  v_saved public.attempt_answers;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can save exam answers.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  if p_option is null or p_option not in ('A', 'B', 'C', 'D') then
    raise exception 'Invalid option. Answer must be A, B, C, or D.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_attempt.submitted_at is not null then
    raise exception 'Cannot save answer: attempt has already been submitted.'
      using errcode = 'P0001', detail = 'ATTEMPT_SUBMITTED';
  end if;

  if now() > (v_attempt.deadline_at + public.attempt_grace()) then
    raise exception 'Cannot save answer: attempt deadline has passed.'
      using errcode = 'P0001', detail = 'ATTEMPT_EXPIRED';
  end if;

  if not exists (
    select 1
    from public.questions q
    where q.id = p_question_id
      and q.exam_id = v_attempt.exam_id
  ) then
    raise exception 'Question does not belong to this exam.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  insert into public.attempt_answers (
    attempt_id,
    question_id,
    selected_option,
    saved_at
  )
  values (
    p_attempt_id,
    p_question_id,
    p_option,
    now()
  )
  on conflict (attempt_id, question_id) do update
    set selected_option = excluded.selected_option,
        saved_at = now()
  returning * into v_saved;

  return v_saved;
end;
$$;

revoke execute on function public.save_answer(uuid, uuid, text) from public, anon;
grant execute on function public.save_answer(uuid, uuid, text) to authenticated, service_role;

create or replace function public.submit_attempt(p_attempt_id uuid)
returns public.attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts;
  v_total integer;
  v_correct integer;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can submit an exam attempt.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_attempt.submitted_at is not null then
    return v_attempt;
  end if;

  select count(*)::integer
    into v_total
  from public.questions q
  where q.exam_id = v_attempt.exam_id;

  select count(*)::integer
    into v_correct
  from public.attempt_answers aa
  join public.questions q
    on q.id = aa.question_id
   and q.exam_id = v_attempt.exam_id
  join public.question_keys qk
    on qk.question_id = q.id
  where aa.attempt_id = v_attempt.id
    and aa.selected_option = qk.correct_option;

  update public.attempts
     set correct_count = v_correct,
         total_questions = v_total,
         submitted_at = now()
   where id = v_attempt.id
  returning * into v_attempt;

  return v_attempt;
end;
$$;

revoke execute on function public.submit_attempt(uuid) from public, anon;
grant execute on function public.submit_attempt(uuid) to authenticated, service_role;

create or replace function public.finalize_expired_attempts(p_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_is_privileged boolean;
begin
  if p_exam_id is null then
    raise exception 'Exam ID is required.'
      using errcode = 'P0001', detail = 'EXAM_NOT_PUBLISHED';
  end if;

  v_is_privileged := (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  );

  if not v_is_privileged then
    if v_user_id is null or not public.is_active_student() then
      raise exception 'Authentication required.'
        using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
    end if;

    if not exists (
      select 1
      from public.exams e
      join public.enrollments en
        on en.class_id = e.class_id
       and en.student_id = v_user_id
      where e.id = p_exam_id
        and e.is_published = true
    ) and not exists (
      select 1
      from public.attempts a
      where a.exam_id = p_exam_id
        and a.student_id = v_user_id
    ) then
      raise exception 'Exam not found or access denied.'
        using errcode = 'P0001', detail = 'NOT_ENROLLED';
    end if;
  end if;

  return public._finalize_expired_attempts_internal(
    p_exam_id,
    case when v_is_privileged then null else v_user_id end
  );
end;
$$;

revoke execute on function public.finalize_expired_attempts(uuid) from public, anon;
grant execute on function public.finalize_expired_attempts(uuid) to authenticated, service_role;

create or replace function public.get_attempt_review(p_attempt_id uuid)
returns table (
  display_order integer,
  question_position integer,
  question_id uuid,
  question_text text,
  option_a text,
  option_b text,
  option_c text,
  option_d text,
  selected_option text,
  correct_option text,
  is_correct boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_exam_id uuid;
  v_student_id uuid;
  v_deadline_at timestamptz;
  v_submitted_at timestamptz;
  v_shuffle_seed integer;
  v_closes_at timestamptz;
begin
  if not v_is_admin and (v_user_id is null or not public.is_active_student()) then
    raise exception 'Authentication required.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  select
    a.exam_id,
    a.student_id,
    a.deadline_at,
    a.submitted_at,
    a.shuffle_seed,
    e.closes_at
  into
    v_exam_id,
    v_student_id,
    v_deadline_at,
    v_submitted_at,
    v_shuffle_seed,
    v_closes_at
  from public.attempts a
  join public.exams e
    on e.id = a.exam_id
  where a.id = p_attempt_id;

  if not found or (not v_is_admin and v_student_id <> v_user_id) then
    raise exception 'Attempt not found or access denied.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if now() <= v_closes_at then
    raise exception 'Answer review is only available after the exam closes.'
      using errcode = 'P0001', detail = 'REVIEW_NOT_AVAILABLE';
  end if;

  if v_submitted_at is null then
    if now() < v_deadline_at then
      raise exception 'Answer review is unavailable while a reopened attempt is still in progress.'
        using errcode = 'P0001', detail = 'REVIEW_NOT_AVAILABLE';
    end if;

    perform public._finalize_expired_attempts_internal(v_exam_id, null);
  end if;

  return query
  select
    (row_number() over (
      order by md5(v_shuffle_seed::text || ':' || q.id::text), q.position, q.id
    ))::integer as display_order,
    q.position as question_position,
    q.id as question_id,
    q.question_text,
    q.option_a,
    q.option_b,
    q.option_c,
    q.option_d,
    aa.selected_option,
    qk.correct_option,
    coalesce(aa.selected_option = qk.correct_option, false) as is_correct
  from public.questions q
  join public.question_keys qk
    on qk.question_id = q.id
  left join public.attempt_answers aa
    on aa.attempt_id = p_attempt_id
   and aa.question_id = q.id
  where q.exam_id = v_exam_id
  order by md5(v_shuffle_seed::text || ':' || q.id::text), q.position, q.id;
end;
$$;

revoke execute on function public.get_attempt_review(uuid) from public, anon;
grant execute on function public.get_attempt_review(uuid) to authenticated, service_role;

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

  -- Reset active violation_count while preserving historical rows in public.attempt_violations
  update public.attempts
     set submitted_at = null,
         correct_count = null,
         total_questions = null,
         violation_count = 0,
         deadline_at = now() + make_interval(mins => p_extra_minutes)
   where id = p_attempt_id
  returning * into v_attempt;

  if not found then
    raise exception 'Attempt not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  return v_attempt;
end;
$$;

revoke execute on function public.reopen_attempt(uuid, integer) from public, anon;
grant execute on function public.reopen_attempt(uuid, integer) to authenticated, service_role;

-- Drop old 2-argument signature to avoid ambiguous overloads
drop function if exists public.record_attempt_violation(uuid, text);

create or replace function public.record_attempt_violation(
  p_attempt_id uuid,
  p_reason text default null,
  p_duration_ms integer default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts;
  v_kind text;
  v_new_count integer;
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can record attempt violations.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  if v_attempt.submitted_at is not null or now() >= v_attempt.deadline_at then
    return v_attempt.violation_count;
  end if;

  v_kind := case lower(trim(coalesce(p_reason, '')))
    when 'fullscreen_exit' then 'fullscreen_exit'
    when 'tab_switch' then 'tab_switch'
    when 'window_blur' then 'window_blur'
    when 'screenshot_key' then 'screenshot_key'
    when 'devtools_shortcut' then 'devtools_shortcut'
    when 'other' then 'other'
    else 'other'
  end;

  insert into public.attempt_violations (attempt_id, kind, duration_ms)
  values (p_attempt_id, v_kind, p_duration_ms);

  update public.attempts
     set violation_count = violation_count + 1
   where id = p_attempt_id
  returning violation_count into v_new_count;

  return v_new_count;
end;
$$;

revoke execute on function public.record_attempt_violation(uuid, text, integer) from public, anon;
grant execute on function public.record_attempt_violation(uuid, text, integer) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Optional pg_cron schedule for every-minute expired-attempt finalization
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (
      select 1 from cron.job where jobname = 'finalize-expired-exam-attempts'
    ) then
      perform cron.schedule(
        'finalize-expired-exam-attempts',
        '* * * * *',
        'select public.finalize_all_expired();'
      );
    end if;
  end if;
end
$$;
