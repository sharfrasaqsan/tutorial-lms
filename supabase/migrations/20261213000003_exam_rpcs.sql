-- ============================================================================
-- Migration 03: Percentage Function/View and Exam Attempt RPC Functions
-- All privileged RPCs use SECURITY DEFINER with `set search_path = ''`,
-- explicit schema qualification, and strict caller/timing validation.
-- ============================================================================

-- ============================================================================
-- PERCENTAGE CALCULATION (1 decimal place; raw counts stored in attempts)
-- ============================================================================
create or replace function public.calc_percentage(
  p_correct_count integer,
  p_total_questions integer
)
returns numeric(5,1)
language sql
immutable
set search_path = ''
as $$
  select case
    when p_correct_count is null or p_total_questions is null or p_total_questions <= 0 then null
    else round((p_correct_count * 100.0) / p_total_questions, 1)::numeric(5,1)
  end;
$$;

revoke execute on function public.calc_percentage(integer, integer) from public, anon;
grant execute on function public.calc_percentage(integer, integer) to authenticated, service_role;

-- View with security_invoker = true so RLS on public.attempts is strictly enforced
create or replace view public.attempt_results
with (security_invoker = true)
as
select
  a.id,
  a.exam_id,
  a.student_id,
  a.started_at,
  a.deadline_at,
  a.submitted_at,
  a.correct_count,
  a.total_questions,
  a.shuffle_seed,
  public.calc_percentage(a.correct_count, a.total_questions) as percentage
from public.attempts a;

revoke all on table public.attempt_results from public, anon;
grant select on table public.attempt_results to authenticated, service_role;

-- ============================================================================
-- 1. start_attempt(p_exam_id)
-- Starts a new attempt (or resumes an active unsubmitted attempt before deadline).
-- ============================================================================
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
    raise exception 'Only active students can start an exam attempt.';
  end if;

  if p_exam_id is null then
    raise exception 'Exam ID is required.';
  end if;

  -- Serialize concurrent start requests for the same (exam, student)
  perform pg_advisory_xact_lock(hashtext(p_exam_id::text), hashtext(v_user_id::text));

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id;

  if not found or not v_exam.is_published then
    raise exception 'Exam not found or is not published.';
  end if;

  if not exists (
    select 1
    from public.enrollments en
    where en.class_id = v_exam.class_id
      and en.student_id = v_user_id
  ) then
    raise exception 'You are not enrolled in the class for this exam.';
  end if;

  -- Check if an attempt already exists (supports resuming, including admin-reopened attempts)
  select *
    into v_attempt
  from public.attempts a
  where a.exam_id = p_exam_id
    and a.student_id = v_user_id
  for update;

  if found then
    if v_attempt.submitted_at is not null then
      raise exception 'You have already submitted this exam.';
    end if;

    if now() >= v_attempt.deadline_at then
      raise exception 'Your exam attempt has expired.';
    end if;

    return v_attempt;
  end if;

  -- No existing attempt: enforce exam schedule window strictly
  if now() < v_exam.opens_at then
    raise exception 'This exam has not opened yet.';
  end if;

  if now() >= v_exam.closes_at then
    raise exception 'This exam has already closed.';
  end if;

  if not exists (
    select 1
    from public.questions q
    where q.exam_id = p_exam_id
  ) then
    raise exception 'This exam has no questions configured yet.';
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

-- ============================================================================
-- 2. get_attempt_questions(p_attempt_id)
-- Returns questions (NO answer keys) in deterministic shuffled order, saved
-- answers, and deadline_at — only for the owner of an unsubmitted, unexpired attempt.
-- ============================================================================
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
    raise exception 'Only active students can access exam questions.';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.';
  end if;

  if v_attempt.submitted_at is not null then
    raise exception 'This attempt has already been submitted.';
  end if;

  if now() >= v_attempt.deadline_at then
    raise exception 'The time limit for this attempt has expired.';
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

-- ============================================================================
-- 3. save_answer(p_attempt_id, p_question_id, p_option)
-- Rejects if submitted or past deadline_at (with 5 seconds of network grace).
-- ============================================================================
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
    raise exception 'Only active students can save exam answers.';
  end if;

  if p_option is null or p_option not in ('A', 'B', 'C', 'D') then
    raise exception 'Invalid option. Answer must be A, B, C, or D.';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.';
  end if;

  if v_attempt.submitted_at is not null then
    raise exception 'Cannot save answer: attempt has already been submitted.';
  end if;

  if now() > (v_attempt.deadline_at + interval '5 seconds') then
    raise exception 'Cannot save answer: attempt deadline has passed.';
  end if;

  if not exists (
    select 1
    from public.questions q
    where q.id = p_question_id
      and q.exam_id = v_attempt.exam_id
  ) then
    raise exception 'Question does not belong to this exam.';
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

-- ============================================================================
-- 4. submit_attempt(p_attempt_id)
-- Finalizes an attempt: grades saved answers against question_keys and stores
-- raw correct_count, total_questions, and submitted_at.
-- ============================================================================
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
    raise exception 'Only active students can submit an exam attempt.';
  end if;

  select *
    into v_attempt
  from public.attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_user_id then
    raise exception 'Attempt not found or access denied.';
  end if;

  -- Idempotent return if already submitted/finalized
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

-- ============================================================================
-- 5. finalize_expired_attempts(p_exam_id)
-- Admin or student-safe lazy finalizer for attempts whose deadline_at has passed.
-- ============================================================================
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
  v_exam_total integer;
  v_total_finalized integer := 0;
  v_own_finalized integer := 0;
begin
  if p_exam_id is null then
    raise exception 'Exam ID is required.';
  end if;

  v_is_privileged := (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  );

  if not v_is_privileged then
    if v_user_id is null or not public.is_active_student() then
      raise exception 'Authentication required.';
    end if;

    -- Ensure the calling student is enrolled in the exam's class (or owns an attempt)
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
      raise exception 'Exam not found or access denied.';
    end if;
  end if;

  select count(*)::integer
    into v_exam_total
  from public.questions q
  where q.exam_id = p_exam_id;

  with expired as (
    select a.id, a.student_id
    from public.attempts a
    where a.exam_id = p_exam_id
      and a.submitted_at is null
      and a.deadline_at <= now()
    for update skip locked
  ),
  scored as (
    select
      ex.id,
      ex.student_id,
      count(qk.question_id)::integer as correct_cnt
    from expired ex
    left join public.attempt_answers aa
      on aa.attempt_id = ex.id
    left join public.questions q
      on q.id = aa.question_id
     and q.exam_id = p_exam_id
    left join public.question_keys qk
      on qk.question_id = q.id
     and qk.correct_option = aa.selected_option
    group by ex.id, ex.student_id
  ),
  updated as (
    update public.attempts target
       set correct_count = s.correct_cnt,
           total_questions = v_exam_total,
           submitted_at = now()
      from scored s
     where target.id = s.id
    returning target.student_id
  )
  select
    count(*)::integer,
    count(*) filter (where student_id = v_user_id)::integer
  into v_total_finalized, v_own_finalized
  from updated;

  if v_is_privileged then
    return coalesce(v_total_finalized, 0);
  end if;

  return coalesce(v_own_finalized, 0);
end;
$$;

revoke execute on function public.finalize_expired_attempts(uuid) from public, anon;
grant execute on function public.finalize_expired_attempts(uuid) to authenticated, service_role;

-- ============================================================================
-- 6. get_attempt_review(p_attempt_id)
-- Returns each question, the student's answer, and correct_option ONLY when
-- now() > the exam's closes_at (and the attempt is not actively reopened).
-- ============================================================================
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
    raise exception 'Authentication required.';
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
    raise exception 'Attempt not found or access denied.';
  end if;

  if now() <= v_closes_at then
    raise exception 'Answer review is only available after the exam closes.';
  end if;

  if v_submitted_at is null then
    if now() < v_deadline_at then
      raise exception 'Answer review is unavailable while a reopened attempt is still in progress.';
    end if;

    perform public.finalize_expired_attempts(v_exam_id);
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

-- ============================================================================
-- 7. reopen_attempt(p_attempt_id, p_extra_minutes)
-- Admin only: clears submitted_at, correct_count, and total_questions, and
-- extends deadline_at to now() + p_extra_minutes.
-- ============================================================================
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
    raise exception 'Admin access required to reopen an attempt.';
  end if;

  if p_extra_minutes is null or p_extra_minutes <= 0 then
    raise exception 'Extra minutes must be greater than 0.';
  end if;

  update public.attempts
     set submitted_at = null,
         correct_count = null,
         total_questions = null,
         deadline_at = now() + make_interval(mins => p_extra_minutes)
   where id = p_attempt_id
  returning * into v_attempt;

  if not found then
    raise exception 'Attempt not found.';
  end if;

  return v_attempt;
end;
$$;

revoke execute on function public.reopen_attempt(uuid, integer) from public, anon;
grant execute on function public.reopen_attempt(uuid, integer) to authenticated, service_role;
