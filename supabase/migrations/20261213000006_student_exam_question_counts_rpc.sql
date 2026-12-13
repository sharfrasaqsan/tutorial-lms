-- ============================================================================
-- Migration 06: Student-Safe Exam Question Count RPC
-- Allows active students to read only the question count for published exams
-- of classes they are enrolled in, without touching service_role or granting
-- direct SELECT on public.questions.
-- ============================================================================

create or replace function public.get_published_exam_question_counts(
  p_exam_ids uuid[]
)
returns table (
  exam_id uuid,
  question_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not (public.is_active_student() or public.is_admin()) then
    raise exception 'Authentication required.';
  end if;

  if p_exam_ids is null or cardinality(p_exam_ids) = 0 then
    return;
  end if;

  return query
  select
    e.id as exam_id,
    count(q.id)::integer as question_count
  from public.exams e
  left join public.questions q
    on q.exam_id = e.id
  where e.id = any(p_exam_ids)
    and (
      public.is_admin()
      or (
        e.is_published = true
        and exists (
          select 1
          from public.enrollments en
          where en.class_id = e.class_id
            and en.student_id = v_user_id
        )
      )
    )
  group by e.id;
end;
$$;

revoke execute on function public.get_published_exam_question_counts(uuid[]) from public, anon;
grant execute on function public.get_published_exam_question_counts(uuid[]) to authenticated, service_role;
