-- ============================================================================
-- Migration 14: Post-Attempt Answer Key Corrections, Question Voiding,
-- Audit History (key_corrections), and Race-Free Exam Lifecycle RPCs
-- ============================================================================

-- 1. Support voided questions ('award_all' | 'exclude')
alter table public.questions
  add column if not exists void_policy text
  check (void_policy in ('award_all', 'exclude'));

-- 2. Key corrections & voiding audit table (admin SELECT only)
create table if not exists public.key_corrections (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  action_type text not null default 'key_change' check (
    action_type in ('key_change', 'void_award_all', 'void_exclude')
  ),
  old_option text,
  new_option text,
  reason text not null default '',
  corrected_by uuid not null references public.profiles(id),
  corrected_at timestamptz not null default now(),
  attempts_affected integer not null default 0,
  results_changed integer not null default 0
);

create index if not exists idx_key_corrections_exam_at
  on public.key_corrections (exam_id, corrected_at desc);

alter table public.key_corrections enable row level security;

revoke all on table public.key_corrections from public, anon;
grant select on table public.key_corrections to authenticated;
grant all on table public.key_corrections to service_role;

drop policy if exists key_corrections_admin_select on public.key_corrections;
create policy key_corrections_admin_select
  on public.key_corrections
  for select
  to authenticated
  using ((select public.is_admin()));

-- 3. Void-policy-aware scoring in submit_attempt & _finalize_expired_attempts_internal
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
  where q.exam_id = v_attempt.exam_id
    and q.void_policy is distinct from 'exclude';

  select count(*)::integer
    into v_correct
  from public.questions q
  left join public.question_keys qk
    on qk.question_id = q.id
  left join public.attempt_answers aa
    on aa.attempt_id = v_attempt.id
   and aa.question_id = q.id
  where q.exam_id = v_attempt.exam_id
    and q.void_policy is distinct from 'exclude'
    and (
      q.void_policy = 'award_all'
      or (q.void_policy is null and aa.selected_option = qk.correct_option)
    );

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
      and q.void_policy is distinct from 'exclude'
    group by q.exam_id
  ),
  scored as (
    select
      ex.id,
      ex.student_id,
      coalesce(et.total_questions, 0) as total_questions,
      count(q.id) filter (
        where q.void_policy = 'award_all'
           or (q.void_policy is null and aa.selected_option = qk.correct_option)
      )::integer as correct_cnt
    from expired ex
    left join exam_totals et
      on et.exam_id = ex.exam_id
    left join public.questions q
      on q.exam_id = ex.exam_id
     and q.void_policy is distinct from 'exclude'
    left join public.question_keys qk
      on qk.question_id = q.id
    left join public.attempt_answers aa
      on aa.attempt_id = ex.id
     and aa.question_id = q.id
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

-- Serialize start_attempt against admin_set_exam_published using FOR SHARE on exams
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
  where e.id = p_exam_id
  for share;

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

-- 4. Shared internal regrader for submitted attempts
create or replace function public._regrade_submitted_attempts(p_exam_id uuid)
returns table (attempts_affected integer, results_changed integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_affected integer := 0;
  v_changed integer := 0;
begin
  select count(*)::integer
    into v_total
  from public.questions q
  where q.exam_id = p_exam_id
    and q.void_policy is distinct from 'exclude';

  with submitted as (
    select a.id, a.correct_count as old_correct, a.total_questions as old_total
    from public.attempts a
    where a.exam_id = p_exam_id
      and a.submitted_at is not null
    for update
  ),
  recalculated as (
    select
      s.id,
      s.old_correct,
      s.old_total,
      count(q.id) filter (
        where q.void_policy = 'award_all'
           or (q.void_policy is null and aa.selected_option = qk.correct_option)
      )::integer as new_correct
    from submitted s
    left join public.questions q
      on q.exam_id = p_exam_id
     and q.void_policy is distinct from 'exclude'
    left join public.question_keys qk
      on qk.question_id = q.id
    left join public.attempt_answers aa
      on aa.attempt_id = s.id
     and aa.question_id = q.id
    group by s.id, s.old_correct, s.old_total
  ),
  updated as (
    update public.attempts target
       set correct_count = r.new_correct,
           total_questions = v_total
      from recalculated r
     where target.id = r.id
    returning
      (r.old_correct is distinct from r.new_correct or r.old_total is distinct from v_total) as changed
  )
  select
    count(*)::integer,
    count(*) filter (where changed)::integer
  into v_affected, v_changed
  from updated;

  return query select coalesce(v_affected, 0), coalesce(v_changed, 0);
end;
$$;

revoke execute on function public._regrade_submitted_attempts(uuid) from public, anon, authenticated;
grant execute on function public._regrade_submitted_attempts(uuid) to service_role;

-- 5. Admin RPC: correct answer key + regrade all submitted attempts atomically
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

  return jsonb_build_object(
    'attempts_affected', v_affected,
    'results_changed', v_changed
  );
end;
$$;

revoke execute on function public.admin_correct_answer_key(uuid, text, text) from public, anon;
grant execute on function public.admin_correct_answer_key(uuid, text, text) to authenticated, service_role;

-- 6. Admin RPC: void a question ('award_all' or 'exclude') + regrade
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

  return jsonb_build_object(
    'attempts_affected', v_affected,
    'results_changed', v_changed
  );
end;
$$;

revoke execute on function public.admin_void_question(uuid, text) from public, anon;
grant execute on function public.admin_void_question(uuid, text) to authenticated, service_role;

-- 7. Race-free exam lifecycle RPCs (FOR UPDATE on exams)
create or replace function public.admin_update_exam(
  p_exam_id uuid,
  p_class_id uuid,
  p_title text,
  p_opens_at timestamptz,
  p_closes_at timestamptz,
  p_duration_minutes integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
  v_title text := btrim(coalesce(p_title, ''));
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_class_id is null or v_title = '' or p_opens_at is null or p_closes_at is null
     or p_closes_at <= p_opens_at
     or p_duration_minutes is null or p_duration_minutes <= 0
     or (p_closes_at - p_opens_at) < make_interval(mins => p_duration_minutes) then
    raise exception 'Invalid exam schedule or duration.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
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

  if exists (select 1 from public.attempts a where a.exam_id = p_exam_id) then
    raise exception 'Exam settings are locked because student attempts already exist.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  if v_exam.is_published and now() >= v_exam.opens_at and now() < v_exam.closes_at then
    raise exception 'Exam settings are locked while the exam is open.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  update public.exams
     set class_id = p_class_id,
         title = v_title,
         opens_at = p_opens_at,
         closes_at = p_closes_at,
         duration_minutes = p_duration_minutes
   where id = p_exam_id;
end;
$$;

revoke execute on function public.admin_update_exam(uuid, uuid, text, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.admin_update_exam(uuid, uuid, text, timestamptz, timestamptz, integer) to authenticated, service_role;

create or replace function public.admin_set_exam_published(
  p_exam_id uuid,
  p_published boolean
)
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

  if p_published then
    if not exists (select 1 from public.questions q where q.exam_id = p_exam_id) then
      raise exception 'Add at least one question before publishing this exam.'
        using errcode = 'P0001', detail = 'NO_QUESTIONS';
    end if;
  else
    if exists (select 1 from public.attempts a where a.exam_id = p_exam_id) then
      raise exception 'Cannot unpublish because student attempts already exist.'
        using errcode = 'P0001', detail = 'EXAM_LOCKED';
    end if;
  end if;

  update public.exams
     set is_published = p_published
   where id = p_exam_id;
end;
$$;

revoke execute on function public.admin_set_exam_published(uuid, boolean) from public, anon;
grant execute on function public.admin_set_exam_published(uuid, boolean) to authenticated, service_role;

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
end;
$$;

revoke execute on function public.admin_delete_exam(uuid) from public, anon;
grant execute on function public.admin_delete_exam(uuid) to authenticated, service_role;
