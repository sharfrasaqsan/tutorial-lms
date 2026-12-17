-- ============================================================================
-- Migration 19: Question Media Bucket (Private), Image Columns, & RPCs
-- ============================================================================

-- 1. Create private Storage bucket "question-media" (2 MB max, JPEG/PNG/WebP)
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'question-media',
  'question-media',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- 2. Add nullable media path columns to public.questions
alter table public.questions
  add column if not exists question_image_path text,
  add column if not exists option_a_image_path text,
  add column if not exists option_b_image_path text,
  add column if not exists option_c_image_path text,
  add column if not exists option_d_image_path text;

-- 3. Storage RLS policies for question-media
drop policy if exists question_media_admin_all on storage.objects;
create policy question_media_admin_all
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'question-media'
    and (select public.is_admin())
  )
  with check (
    bucket_id = 'question-media'
    and (select public.is_admin())
  );

-- Students can SELECT media objects ONLY for exams where they already have an attempt.
-- Never grant direct SELECT for exams the student has not started.
drop policy if exists question_media_student_select on storage.objects;
create policy question_media_student_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'question-media'
    and (select public.is_active_student())
    and exists (
      select 1
      from public.attempts a
      join public.questions q
        on q.exam_id = a.exam_id
      where a.student_id = (select auth.uid())
        and storage.objects.name in (
          q.question_image_path,
          q.option_a_image_path,
          q.option_b_image_path,
          q.option_c_image_path,
          q.option_d_image_path
        )
    )
  );

-- 4. Update admin_save_exam_question to persist optional image paths
drop function if exists public.admin_save_exam_question(uuid, uuid, text, text, text, text, text, text);

create or replace function public.admin_save_exam_question(
  p_exam_id uuid,
  p_question_id uuid,
  p_question_text text,
  p_option_a text,
  p_option_b text,
  p_option_c text,
  p_option_d text,
  p_correct_option text,
  p_question_image_path text default null,
  p_option_a_image_path text default null,
  p_option_b_image_path text default null,
  p_option_c_image_path text default null,
  p_option_d_image_path text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
  v_has_attempts boolean;
  v_next_pos integer;
  v_saved_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_correct_option is null or p_correct_option not in ('A', 'B', 'C', 'D') then
    raise exception 'Correct option must be A, B, C, or D.'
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

  select exists (
    select 1 from public.attempts a where a.exam_id = p_exam_id
  ) into v_has_attempts;

  if v_has_attempts then
    raise exception 'Questions cannot be modified because students have already started or submitted attempts.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  if v_exam.is_published then
    raise exception 'Questions can only be added or edited while the exam is a draft.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  if p_question_id is null then
    select coalesce(max(q.position), 0) + 1
      into v_next_pos
    from public.questions q
    where q.exam_id = p_exam_id;

    insert into public.questions (
      exam_id,
      position,
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      question_image_path,
      option_a_image_path,
      option_b_image_path,
      option_c_image_path,
      option_d_image_path
    )
    values (
      p_exam_id,
      v_next_pos,
      btrim(p_question_text),
      btrim(p_option_a),
      btrim(p_option_b),
      btrim(p_option_c),
      btrim(p_option_d),
      nullif(btrim(coalesce(p_question_image_path, '')), ''),
      nullif(btrim(coalesce(p_option_a_image_path, '')), ''),
      nullif(btrim(coalesce(p_option_b_image_path, '')), ''),
      nullif(btrim(coalesce(p_option_c_image_path, '')), ''),
      nullif(btrim(coalesce(p_option_d_image_path, '')), '')
    )
    returning id into v_saved_id;

    insert into public.question_keys (question_id, correct_option)
    values (v_saved_id, p_correct_option);
  else
    update public.questions
       set question_text = btrim(p_question_text),
           option_a = btrim(p_option_a),
           option_b = btrim(p_option_b),
           option_c = btrim(p_option_c),
           option_d = btrim(p_option_d),
           question_image_path = nullif(btrim(coalesce(p_question_image_path, '')), ''),
           option_a_image_path = nullif(btrim(coalesce(p_option_a_image_path, '')), ''),
           option_b_image_path = nullif(btrim(coalesce(p_option_b_image_path, '')), ''),
           option_c_image_path = nullif(btrim(coalesce(p_option_c_image_path, '')), ''),
           option_d_image_path = nullif(btrim(coalesce(p_option_d_image_path, '')), '')
     where id = p_question_id
       and exam_id = p_exam_id
    returning id into v_saved_id;

    if not found then
      raise exception 'Question not found in this exam.'
        using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
    end if;

    update public.question_keys
       set correct_option = p_correct_option
     where question_id = v_saved_id;
  end if;

  return v_saved_id;
end;
$$;

revoke execute on function public.admin_save_exam_question(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_save_exam_question(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text) to authenticated, service_role;

-- 5. Extend get_attempt_questions to return media paths
drop function if exists public.get_attempt_questions(uuid);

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
  deadline_at timestamptz,
  question_image_path text,
  option_a_image_path text,
  option_b_image_path text,
  option_c_image_path text,
  option_d_image_path text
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
    v_attempt.deadline_at,
    q.question_image_path,
    q.option_a_image_path,
    q.option_b_image_path,
    q.option_c_image_path,
    q.option_d_image_path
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

-- 6. Extend get_attempt_review to return media paths (and honor void_policy)
drop function if exists public.get_attempt_review(uuid);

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
  is_correct boolean,
  question_image_path text,
  option_a_image_path text,
  option_b_image_path text,
  option_c_image_path text,
  option_d_image_path text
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
    case
      when q.void_policy = 'award_all' then true
      else coalesce(aa.selected_option = qk.correct_option, false)
    end as is_correct,
    q.question_image_path,
    q.option_a_image_path,
    q.option_b_image_path,
    q.option_c_image_path,
    q.option_d_image_path
  from public.questions q
  join public.question_keys qk
    on qk.question_id = q.id
  left join public.attempt_answers aa
    on aa.attempt_id = p_attempt_id
   and aa.question_id = q.id
  where q.exam_id = v_exam_id
    and q.void_policy is distinct from 'exclude'
  order by md5(v_shuffle_seed::text || ':' || q.id::text), q.position, q.id;
end;
$$;

revoke execute on function public.get_attempt_review(uuid) from public, anon;
grant execute on function public.get_attempt_review(uuid) to authenticated, service_role;
