-- ============================================================================
-- Migration 15: Trigram Search Indexes, Pagination Indexes, and
-- Bounded Student Home Summary RPC
-- ============================================================================

-- 1. Optional pg_trgm extension + trigram GIN indexes for student search
do $$
begin
  create extension if not exists pg_trgm;
exception when others then
  null;
end
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute 'create index if not exists idx_profiles_student_fullname_trgm on public.profiles using gin (full_name gin_trgm_ops) where role = ''student''';
    execute 'create index if not exists idx_profiles_student_code_trgm on public.profiles using gin (student_code gin_trgm_ops) where role = ''student''';
  end if;
end
$$;

-- 2. Supporting indexes for server-side .range() pagination
create index if not exists idx_profiles_student_code_desc
  on public.profiles (student_code desc)
  where role = 'student';

create index if not exists idx_notes_class_created_desc
  on public.notes (class_id, created_at desc);

create index if not exists idx_attempts_exam_student
  on public.attempts (exam_id, student_id);

-- 3. Bounded Student Home Summary RPC (SECURITY INVOKER — RLS enforced)
create or replace function public.get_student_home_summary()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_next_exam jsonb;
  v_latest_marks jsonb;
  v_recent_notes jsonb;
begin
  -- Next exam: soonest open or upcoming published exam (excluding submitted)
  with candidate_exams as (
    select
      e.id as exam_id,
      e.title,
      c.name as class_name,
      c.academic_year,
      e.opens_at,
      e.closes_at,
      e.duration_minutes,
      a.id as attempt_id,
      a.submitted_at,
      a.deadline_at,
      case
        when a.id is not null and a.submitted_at is null and v_now < a.deadline_at then 'continue'
        when v_now >= e.opens_at and v_now < e.closes_at and a.id is null then 'start'
        when v_now < e.opens_at and a.id is null then 'upcoming'
        else null
      end as action_kind
    from public.exams e
    join public.classes c on c.id = e.class_id
    left join public.attempts a
      on a.exam_id = e.id
     and a.student_id = (select auth.uid())
    where e.is_published = true
      and e.closes_at > v_now
  )
  select jsonb_build_object(
    'examId', ce.exam_id,
    'title', ce.title,
    'className', ce.class_name,
    'academicYear', ce.academic_year,
    'opensAt', ce.opens_at,
    'closesAt', ce.closes_at,
    'durationMinutes', ce.duration_minutes,
    'actionKind', ce.action_kind,
    'attemptId', ce.attempt_id
  )
  into v_next_exam
  from candidate_exams ce
  where ce.action_kind is not null
  order by
    case ce.action_kind
      when 'continue' then 0
      when 'start' then 1
      else 2
    end,
    ce.opens_at asc
  limit 1;

  -- Latest 3 marks (online submitted + paper marks combined)
  with online_recent as (
    select
      'online-' || a.id::text as id,
      'Online'::text as type,
      e.title,
      e.class_id,
      c.name as class_name,
      c.academic_year,
      a.submitted_at as sort_ts,
      false as is_absent,
      public.calc_percentage(a.correct_count, a.total_questions) as percentage,
      coalesce(a.correct_count, 0)::text || ' / ' || coalesce(a.total_questions, 0)::text || ' correct' as detail_label,
      a.id as attempt_id,
      null::date as exam_date
    from public.attempts a
    join public.exams e on e.id = a.exam_id
    join public.classes c on c.id = e.class_id
    where a.submitted_at is not null
    order by a.submitted_at desc
    limit 3
  ),
  paper_recent as (
    select
      'paper-' || pm.id::text as id,
      'Paper'::text as type,
      pe.title,
      pe.class_id,
      c.name as class_name,
      c.academic_year,
      ((pe.exam_date::text || ' 12:00:00+05:30')::timestamptz) as sort_ts,
      (pm.status = 'absent' or pm.marks is null) as is_absent,
      case
        when pm.status = 'absent' or pm.marks is null then null
        else round((pm.marks * 100.0) / pe.max_marks, 1)::numeric(5,1)
      end as percentage,
      case
        when pm.status = 'absent' or pm.marks is null then 'Absent'
        else trim(trailing '.' from trim(trailing '0' from pm.marks::text)) || ' / ' || trim(trailing '.' from trim(trailing '0' from pe.max_marks::text))
      end as detail_label,
      null::uuid as attempt_id,
      pe.exam_date
    from public.paper_marks pm
    join public.paper_exams pe on pe.id = pm.paper_exam_id
    join public.classes c on c.id = pe.class_id
    order by pe.exam_date desc, pm.created_at desc
    limit 3
  ),
  combined as (
    select * from online_recent
    union all
    select * from paper_recent
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'type', c.type,
        'title', c.title,
        'classId', c.class_id,
        'className', c.class_name,
        'academicYear', c.academic_year,
        'sortTs', c.sort_ts,
        'isAbsent', c.is_absent,
        'percentage', c.percentage,
        'detailLabel', c.detail_label,
        'attemptId', c.attempt_id,
        'examDate', c.exam_date
      )
      order by c.sort_ts desc
    ),
    '[]'::jsonb
  )
  into v_latest_marks
  from (
    select *
    from combined
    order by sort_ts desc
    limit 3
  ) c;

  -- Latest 3 notes (file_path excluded)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', n.id,
        'title', n.title,
        'className', coalesce(n.class_name, 'Class'),
        'fileSize', n.file_size,
        'createdAt', n.created_at
      )
      order by n.created_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_notes
  from (
    select n.id, n.title, c.name as class_name, n.file_size, n.created_at
    from public.notes n
    join public.classes c on c.id = n.class_id
    order by n.created_at desc
    limit 3
  ) n;

  return jsonb_build_object(
    'nextExam', v_next_exam,
    'latestMarks', v_latest_marks,
    'recentNotes', v_recent_notes
  );
end;
$$;

revoke execute on function public.get_student_home_summary() from public, anon;
grant execute on function public.get_student_home_summary() to authenticated, service_role;
