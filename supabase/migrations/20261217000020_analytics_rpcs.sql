-- ============================================================================
-- Migration 20: Admin Exam/Class Analytics RPCs & Student Trend Comparison RPC
-- ============================================================================

-- 1. Admin-only per-exam analytics (difficulty, most-chosen wrong option,
--    top 27% vs bottom 27% discrimination index, 10-point score histogram)
create or replace function public.admin_exam_analytics(p_exam_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_summary jsonb;
  v_histogram jsonb;
  v_questions jsonb;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_exam_id is null or not exists (
    select 1 from public.exams e where e.id = p_exam_id
  ) then
    raise exception 'Exam not found.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  with submitted as (
    select
      a.id as attempt_id,
      a.submitted_at,
      round((a.correct_count * 100.0 / a.total_questions)::numeric, 1) as pct
    from public.attempts a
    where a.exam_id = p_exam_id
      and a.submitted_at is not null
      and a.total_questions is not null
      and a.total_questions > 0
  )
  select jsonb_build_object(
    'submitted_count', count(*)::integer,
    'avg_percent', coalesce(round(avg(pct)::numeric, 1), 0),
    'highest_percent', coalesce(max(pct), 0),
    'lowest_percent', coalesce(min(pct), 0)
  )
  into v_summary
  from submitted;

  with buckets as (
    select generate_series(0, 9) as bucket_idx
  ),
  submitted as (
    select
      least(floor((a.correct_count * 100.0 / a.total_questions) / 10.0)::integer, 9) as bucket_idx
    from public.attempts a
    where a.exam_id = p_exam_id
      and a.submitted_at is not null
      and a.total_questions is not null
      and a.total_questions > 0
  ),
  counts as (
    select bucket_idx, count(*)::integer as cnt
    from submitted
    group by bucket_idx
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'bucket',
        case
          when b.bucket_idx = 9 then '90-100'
          else (b.bucket_idx * 10)::text || '-' || (b.bucket_idx * 10 + 9)::text
        end,
        'count',
        coalesce(c.cnt, 0)
      )
      order by b.bucket_idx
    ),
    '[]'::jsonb
  )
  into v_histogram
  from buckets b
  left join counts c on c.bucket_idx = b.bucket_idx;

  with submitted as (
    select
      a.id as attempt_id,
      (a.correct_count::numeric / a.total_questions::numeric) as score_ratio,
      a.submitted_at
    from public.attempts a
    where a.exam_id = p_exam_id
      and a.submitted_at is not null
      and a.total_questions is not null
      and a.total_questions > 0
  ),
  stats as (
    select count(*)::integer as total_submitted from submitted
  ),
  ranked as (
    select
      s.attempt_id,
      row_number() over (order by s.score_ratio desc, s.submitted_at asc, s.attempt_id asc) as top_rn,
      row_number() over (order by s.score_ratio asc, s.submitted_at desc, s.attempt_id desc) as bot_rn,
      greatest(1, ceil((select total_submitted from stats) * 0.27)::integer) as grp_size,
      (select total_submitted from stats) as total_submitted
    from submitted s
  ),
  q_rows as (
    select
      q.id as question_id,
      q.position,
      q.question_text,
      q.void_policy,
      qk.correct_option,
      (select total_submitted from stats) as total_responses,
      (
        select count(*)::integer
        from submitted s
        left join public.attempt_answers aa
          on aa.attempt_id = s.attempt_id
         and aa.question_id = q.id
        where q.void_policy = 'award_all'
           or (q.void_policy is null and aa.selected_option = qk.correct_option)
      ) as correct_count,
      (
        select aa.selected_option
        from submitted s
        join public.attempt_answers aa
          on aa.attempt_id = s.attempt_id
         and aa.question_id = q.id
        where q.void_policy is null
          and aa.selected_option is not null
          and aa.selected_option <> qk.correct_option
        group by aa.selected_option
        order by count(*) desc, aa.selected_option asc
        limit 1
      ) as most_wrong_option,
      (
        select count(*)::integer
        from submitted s
        join public.attempt_answers aa
          on aa.attempt_id = s.attempt_id
         and aa.question_id = q.id
        where q.void_policy is null
          and aa.selected_option = (
            select aa2.selected_option
            from submitted s2
            join public.attempt_answers aa2
              on aa2.attempt_id = s2.attempt_id
             and aa2.question_id = q.id
            where aa2.selected_option is not null
              and aa2.selected_option <> qk.correct_option
            group by aa2.selected_option
            order by count(*) desc, aa2.selected_option asc
            limit 1
          )
      ) as most_wrong_count,
      case
        when (select total_submitted from stats) < 4 then null
        else (
          select round(
            (
              coalesce(avg(case
                when r.top_rn <= r.grp_size then
                  case when q.void_policy = 'award_all' or (q.void_policy is null and aa.selected_option = qk.correct_option) then 1.0 else 0.0 end
              end), 0)
              -
              coalesce(avg(case
                when r.bot_rn <= r.grp_size then
                  case when q.void_policy = 'award_all' or (q.void_policy is null and aa.selected_option = qk.correct_option) then 1.0 else 0.0 end
              end), 0)
            )::numeric,
            2
          )
          from ranked r
          left join public.attempt_answers aa
            on aa.attempt_id = r.attempt_id
           and aa.question_id = q.id
        )
      end as discrimination_index
    from public.questions q
    join public.question_keys qk
      on qk.question_id = q.id
    where q.exam_id = p_exam_id
      and q.void_policy is distinct from 'exclude'
    order by q.position asc
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'question_id', qr.question_id,
        'position', qr.position,
        'question_text', qr.question_text,
        'void_policy', qr.void_policy,
        'correct_option', qr.correct_option,
        'total_responses', qr.total_responses,
        'correct_count', qr.correct_count,
        'difficulty_pct',
          case
            when qr.total_responses > 0
              then round((qr.correct_count * 100.0 / qr.total_responses)::numeric, 1)
            else 0
          end,
        'most_chosen_wrong_option', qr.most_wrong_option,
        'most_chosen_wrong_count', coalesce(qr.most_wrong_count, 0),
        'discrimination_index', qr.discrimination_index
      )
      order by qr.position
    ),
    '[]'::jsonb
  )
  into v_questions
  from q_rows qr;

  return jsonb_build_object(
    'summary', v_summary,
    'histogram', v_histogram,
    'questions', v_questions
  );
end;
$$;

revoke execute on function public.admin_exam_analytics(uuid) from public, anon;
grant execute on function public.admin_exam_analytics(uuid) to authenticated, service_role;

-- 2. Admin-only class trend + at-risk students (>15 pt drop vs their average)
create or replace function public.admin_class_analytics(p_class_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_exam_trend jsonb;
  v_at_risk jsonb;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  with exam_stats as (
    select
      e.id as exam_id,
      e.title,
      c.name as class_name,
      e.opens_at,
      count(a.id)::integer as submitted_count,
      round(avg(a.correct_count * 100.0 / a.total_questions)::numeric, 1) as avg_percent
    from public.exams e
    join public.classes c
      on c.id = e.class_id
    join public.attempts a
      on a.exam_id = e.id
     and a.submitted_at is not null
     and a.total_questions is not null
     and a.total_questions > 0
    where (p_class_id is null or e.class_id = p_class_id)
    group by e.id, e.title, c.name, e.opens_at
    order by e.opens_at asc
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'exam_id', es.exam_id,
        'title', es.title,
        'class_name', es.class_name,
        'opens_at', es.opens_at,
        'submitted_count', es.submitted_count,
        'avg_percent', es.avg_percent
      )
      order by es.opens_at asc
    ),
    '[]'::jsonb
  )
  into v_exam_trend
  from exam_stats es;

  with student_attempts as (
    select
      a.student_id,
      p.full_name,
      p.student_code,
      c.name as class_name,
      e.title as exam_title,
      a.submitted_at,
      (a.correct_count * 100.0 / a.total_questions)::numeric as pct,
      row_number() over (
        partition by a.student_id
        order by a.submitted_at desc, a.id desc
      ) as rn,
      count(*) over (partition by a.student_id) as attempt_cnt,
      avg(a.correct_count * 100.0 / a.total_questions) over (
        partition by a.student_id
      ) as overall_avg
    from public.attempts a
    join public.exams e
      on e.id = a.exam_id
    join public.classes c
      on c.id = e.class_id
    join public.profiles p
      on p.id = a.student_id
    where a.submitted_at is not null
      and a.total_questions is not null
      and a.total_questions > 0
      and p.role = 'student'
      and p.is_active = true
      and (p_class_id is null or e.class_id = p_class_id)
  ),
  at_risk as (
    select
      sa.student_id,
      sa.full_name,
      sa.student_code,
      sa.class_name,
      sa.exam_title as latest_exam_title,
      round(sa.pct, 1) as latest_percent,
      round(sa.overall_avg, 1) as average_percent,
      round((sa.overall_avg - sa.pct)::numeric, 1) as drop_points
    from student_attempts sa
    where sa.rn = 1
      and sa.attempt_cnt >= 2
      and (sa.overall_avg - sa.pct) > 15
    order by (sa.overall_avg - sa.pct) desc, sa.full_name asc
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'student_id', ar.student_id,
        'full_name', ar.full_name,
        'student_code', ar.student_code,
        'class_name', ar.class_name,
        'latest_exam_title', ar.latest_exam_title,
        'latest_percent', ar.latest_percent,
        'average_percent', ar.average_percent,
        'drop_points', ar.drop_points
      )
    ),
    '[]'::jsonb
  )
  into v_at_risk
  from at_risk ar;

  return jsonb_build_object(
    'exam_trend', v_exam_trend,
    'at_risk_students', v_at_risk
  );
end;
$$;

revoke execute on function public.admin_class_analytics(uuid) from public, anon;
grant execute on function public.admin_class_analytics(uuid) to authenticated, service_role;

-- 3. Student-safe RPC: own score trend vs aggregate class average only
--    NEVER returns any other student's ID, name, or individual score.
create or replace function public.get_student_marks_trend()
returns table (
  exam_id uuid,
  title text,
  class_id uuid,
  class_name text,
  submitted_at timestamptz,
  student_percent numeric,
  class_avg_percent numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not public.is_active_student() then
    raise exception 'Only active students can view their marks trend.'
      using errcode = 'P0001', detail = 'NOT_ACTIVE_STUDENT';
  end if;

  return query
  select
    e.id as exam_id,
    e.title,
    e.class_id,
    c.name as class_name,
    a.submitted_at,
    round((a.correct_count * 100.0 / a.total_questions)::numeric, 1) as student_percent,
    (
      select round(avg(a2.correct_count * 100.0 / a2.total_questions)::numeric, 1)
      from public.attempts a2
      where a2.exam_id = e.id
        and a2.submitted_at is not null
        and a2.total_questions is not null
        and a2.total_questions > 0
    ) as class_avg_percent
  from public.attempts a
  join public.exams e
    on e.id = a.exam_id
  join public.classes c
    on c.id = e.class_id
  where a.student_id = v_user_id
    and a.submitted_at is not null
    and a.total_questions is not null
    and a.total_questions > 0
  order by a.submitted_at asc;
end;
$$;

revoke execute on function public.get_student_marks_trend() from public, anon;
grant execute on function public.get_student_marks_trend() to authenticated, service_role;
