-- ============================================================================
-- Migration 22: Academic-Year Rollover RPC + Teacher Assistant Role & RLS
-- ============================================================================

-- 1. Allow 'assistant' in profiles.role (strictly guarded by trigger + RLS)
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('admin', 'assistant', 'student'));

-- 2. class_staff(class_id, staff_id) mapping assistants to assigned classes
create table if not exists public.class_staff (
  class_id uuid not null references public.classes(id) on delete cascade,
  staff_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, staff_id)
);

create index if not exists idx_class_staff_staff_id
  on public.class_staff (staff_id);

alter table public.class_staff enable row level security;

revoke all on table public.class_staff from public, anon, authenticated;
grant select, insert, update, delete on table public.class_staff to authenticated;
grant all on table public.class_staff to service_role;

drop policy if exists class_staff_admin_all on public.class_staff;
create policy class_staff_admin_all
  on public.class_staff
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists class_staff_assistant_select_own on public.class_staff;
create policy class_staff_assistant_select_own
  on public.class_staff
  for select
  to authenticated
  using (staff_id = (select auth.uid()));

-- 3. Staff helper functions (is_admin() remains strictly 'admin' only)
create or replace function public.is_active_assistant()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'assistant'
      and p.is_active = true
  );
$$;

revoke execute on function public.is_active_assistant() from public, anon;
grant execute on function public.is_active_assistant() to authenticated, service_role;

create or replace function public.is_staff_for_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_admin()
    or (
      p_class_id is not null
      and public.is_active_assistant()
      and exists (
        select 1
        from public.class_staff cs
        where cs.class_id = p_class_id
          and cs.staff_id = auth.uid()
      )
    );
$$;

revoke execute on function public.is_staff_for_class(uuid) from public, anon;
grant execute on function public.is_staff_for_class(uuid) to authenticated, service_role;

-- 4. Scoped RLS updates for assistants (ONLY assigned classes' notes/exams/marks)
--    Students, other classes, class_staff, audit_logs, key_corrections remain admin-only.

-- classes: assistants may SELECT assigned classes only (no insert/update/delete)
drop policy if exists classes_select_enrolled_or_admin on public.classes;
create policy classes_select_enrolled_or_admin
  on public.classes
  for select
  to authenticated
  using (
    (select public.is_staff_for_class(id))
    or (
      (select public.is_active_student())
      and exists (
        select 1
        from public.enrollments e
        where e.class_id = classes.id
          and e.student_id = (select auth.uid())
      )
    )
  );

-- enrollments: assistants may SELECT enrollments for assigned classes only
drop policy if exists enrollments_select_own_or_admin on public.enrollments;
create policy enrollments_select_own_or_admin
  on public.enrollments
  for select
  to authenticated
  using (
    (select public.is_staff_for_class(class_id))
    or (
      (select public.is_active_student())
      and student_id = (select auth.uid())
    )
  );

-- notes: assistants have full access for assigned classes
drop policy if exists notes_select_enrolled_or_admin on public.notes;
create policy notes_select_enrolled_or_admin
  on public.notes
  for select
  to authenticated
  using (
    (select public.is_staff_for_class(class_id))
    or (
      (select public.is_active_student())
      and exists (
        select 1
        from public.enrollments e
        where e.class_id = notes.class_id
          and e.student_id = (select auth.uid())
      )
    )
  );

drop policy if exists notes_admin_insert on public.notes;
create policy notes_admin_insert
  on public.notes
  for insert
  to authenticated
  with check ((select public.is_staff_for_class(class_id)));

drop policy if exists notes_admin_update on public.notes;
create policy notes_admin_update
  on public.notes
  for update
  to authenticated
  using ((select public.is_staff_for_class(class_id)))
  with check ((select public.is_staff_for_class(class_id)));

drop policy if exists notes_admin_delete on public.notes;
create policy notes_admin_delete
  on public.notes
  for delete
  to authenticated
  using ((select public.is_staff_for_class(class_id)));

-- storage.objects ('notes' bucket): assistants have CRUD for assigned class folders
drop policy if exists notes_bucket_select_enrolled_or_admin on storage.objects;
create policy notes_bucket_select_enrolled_or_admin
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'notes'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select public.is_staff_for_class(split_part(objects.name, '/', 1)::uuid))
      )
      or (
        (select public.is_active_student())
        and exists (
          select 1
          from public.notes n
          join public.enrollments e
            on e.class_id = n.class_id
          where n.file_path = objects.name
            and e.student_id = (select auth.uid())
        )
      )
    )
  );

drop policy if exists notes_bucket_admin_insert on storage.objects;
create policy notes_bucket_admin_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'notes'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select public.is_staff_for_class(split_part(objects.name, '/', 1)::uuid))
      )
    )
  );

drop policy if exists notes_bucket_admin_update on storage.objects;
create policy notes_bucket_admin_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'notes'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select public.is_staff_for_class(split_part(objects.name, '/', 1)::uuid))
      )
    )
  )
  with check (
    bucket_id = 'notes'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select public.is_staff_for_class(split_part(objects.name, '/', 1)::uuid))
      )
    )
  );

drop policy if exists notes_bucket_admin_delete on storage.objects;
create policy notes_bucket_admin_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'notes'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select public.is_staff_for_class(split_part(objects.name, '/', 1)::uuid))
      )
    )
  );

-- exams: assistants have CRUD for assigned classes
drop policy if exists exams_select_published_enrolled_or_admin on public.exams;
create policy exams_select_published_enrolled_or_admin
  on public.exams
  for select
  to authenticated
  using (
    (select public.is_staff_for_class(class_id))
    or (
      is_published = true
      and (select public.is_active_student())
      and exists (
        select 1
        from public.enrollments e
        where e.class_id = exams.class_id
          and e.student_id = (select auth.uid())
      )
    )
  );

drop policy if exists exams_admin_insert on public.exams;
create policy exams_admin_insert
  on public.exams
  for insert
  to authenticated
  with check ((select public.is_staff_for_class(class_id)));

drop policy if exists exams_admin_update on public.exams;
create policy exams_admin_update
  on public.exams
  for update
  to authenticated
  using ((select public.is_staff_for_class(class_id)))
  with check ((select public.is_staff_for_class(class_id)));

drop policy if exists exams_admin_delete on public.exams;
create policy exams_admin_delete
  on public.exams
  for delete
  to authenticated
  using ((select public.is_staff_for_class(class_id)));

-- questions & question_keys: assistants have CRUD for exams in assigned classes
drop policy if exists questions_admin_all on public.questions;
create policy questions_admin_all
  on public.questions
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.exams e
      where e.id = questions.exam_id
        and (select public.is_staff_for_class(e.class_id))
    )
  )
  with check (
    exists (
      select 1
      from public.exams e
      where e.id = questions.exam_id
        and (select public.is_staff_for_class(e.class_id))
    )
  );

drop policy if exists question_keys_admin_all on public.question_keys;
create policy question_keys_admin_all
  on public.question_keys
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_keys.question_id
        and (select public.is_staff_for_class(e.class_id))
    )
  )
  with check (
    exists (
      select 1
      from public.questions q
      join public.exams e on e.id = q.exam_id
      where q.id = question_keys.question_id
        and (select public.is_staff_for_class(e.class_id))
    )
  );

-- question-media storage: assistants have CRUD for exams in assigned classes
drop policy if exists question_media_admin_all on storage.objects;
create policy question_media_admin_all
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'question-media'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (
          select 1
          from public.exams e
          where e.id = split_part(objects.name, '/', 1)::uuid
            and (select public.is_staff_for_class(e.class_id))
        )
      )
    )
  )
  with check (
    bucket_id = 'question-media'
    and (
      (select public.is_admin())
      or (
        split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (
          select 1
          from public.exams e
          where e.id = split_part(objects.name, '/', 1)::uuid
            and (select public.is_staff_for_class(e.class_id))
        )
      )
    )
  );

-- attempts & attempt_answers: assistants may SELECT for assigned classes
drop policy if exists attempts_select_own_or_admin on public.attempts;
create policy attempts_select_own_or_admin
  on public.attempts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.exams e
      where e.id = attempts.exam_id
        and (select public.is_staff_for_class(e.class_id))
    )
    or (
      (select public.is_active_student())
      and student_id = (select auth.uid())
    )
  );

drop policy if exists attempt_answers_select_own_or_admin on public.attempt_answers;
create policy attempt_answers_select_own_or_admin
  on public.attempt_answers
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.attempts a
      join public.exams e on e.id = a.exam_id
      where a.id = attempt_answers.attempt_id
        and (
          (select public.is_staff_for_class(e.class_id))
          or (
            (select public.is_active_student())
            and a.student_id = (select auth.uid())
          )
        )
    )
  );

-- paper_exams & paper_marks: assistants have CRUD for assigned classes
drop policy if exists paper_exams_admin_all on public.paper_exams;
create policy paper_exams_admin_all
  on public.paper_exams
  for all
  to authenticated
  using ((select public.is_staff_for_class(class_id)))
  with check ((select public.is_staff_for_class(class_id)));

drop policy if exists paper_marks_admin_all on public.paper_marks;
create policy paper_marks_admin_all
  on public.paper_marks
  for all
  to authenticated
  using ((select public.is_staff_for_class(class_id)))
  with check ((select public.is_staff_for_class(class_id)));

-- 5. Update exam/paper RPCs for assigned-class assistants
--    (key_corrections, voiding, reopen, extend, force_submit remain ADMIN-ONLY)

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
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_correct_option is null or p_correct_option not in ('A', 'B', 'C', 'D') then
    raise exception 'Correct option must be A, B, C, or D.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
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
      exam_id, position, question_text,
      option_a, option_b, option_c, option_d,
      question_image_path, option_a_image_path, option_b_image_path,
      option_c_image_path, option_d_image_path
    )
    values (
      p_exam_id, v_next_pos, btrim(p_question_text),
      btrim(p_option_a), btrim(p_option_b), btrim(p_option_c), btrim(p_option_d),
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

create or replace function public.admin_delete_exam_question(
  p_exam_id uuid,
  p_question_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
  v_has_attempts boolean;
begin
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  select exists (
    select 1 from public.attempts a where a.exam_id = p_exam_id
  ) into v_has_attempts;

  if v_has_attempts then
    raise exception 'Questions cannot be deleted because students have already started or submitted attempts.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  if v_exam.is_published then
    raise exception 'Questions can only be deleted while the exam is a draft.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  set constraints public.questions_exam_position_unique deferred;

  delete from public.questions
   where id = p_question_id
     and exam_id = p_exam_id;

  if not found then
    raise exception 'Question not found in this exam.'
      using errcode = 'P0001', detail = 'ATTEMPT_NOT_FOUND';
  end if;

  with ordered as (
    select
      q.id,
      row_number() over (order by q.position, q.id)::integer as new_pos
    from public.questions q
    where q.exam_id = p_exam_id
  )
  update public.questions target
     set position = ordered.new_pos
    from ordered
   where target.id = ordered.id
     and target.position <> ordered.new_pos;
end;
$$;

create or replace function public.admin_import_exam_questions(
  p_exam_id uuid,
  p_mode text,
  p_questions jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
  v_has_attempts boolean;
  v_start_pos integer;
  v_item jsonb;
  v_idx integer := 0;
  v_new_question_id uuid;
  v_correct text;
begin
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_mode is null or p_mode not in ('replace', 'append') then
    raise exception 'Import mode must be replace or append.';
  end if;

  if p_questions is null or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'Provide at least one valid question to import.';
  end if;

  select exists (
    select 1 from public.attempts a where a.exam_id = p_exam_id
  ) into v_has_attempts;

  if v_has_attempts then
    raise exception 'Questions cannot be imported because students have already started or submitted attempts.';
  end if;

  if v_exam.is_published then
    raise exception 'Unpublish the exam back to Draft before importing questions.';
  end if;

  if p_mode = 'replace' then
    delete from public.questions where exam_id = p_exam_id;
    v_start_pos := 1;
  else
    select coalesce(max(q.position), 0) + 1
      into v_start_pos
    from public.questions q
    where q.exam_id = p_exam_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_questions)
  loop
    v_correct := upper(btrim(coalesce(v_item->>'correct_option', '')));
    if v_correct not in ('A', 'B', 'C', 'D') then
      raise exception 'Invalid correct option at imported item %.', (v_idx + 1);
    end if;

    insert into public.questions (
      exam_id, position, question_text,
      option_a, option_b, option_c, option_d
    )
    values (
      p_exam_id, v_start_pos + v_idx,
      btrim(coalesce(v_item->>'question_text', '')),
      btrim(coalesce(v_item->>'option_a', '')),
      btrim(coalesce(v_item->>'option_b', '')),
      btrim(coalesce(v_item->>'option_c', '')),
      btrim(coalesce(v_item->>'option_d', ''))
    )
    returning id into v_new_question_id;

    insert into public.question_keys (question_id, correct_option)
    values (v_new_question_id, v_correct);

    v_idx := v_idx + 1;
  end loop;

  return v_idx;
end;
$$;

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
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id)
     or not public.is_staff_for_class(p_class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_class_id is null or v_title = '' or p_opens_at is null or p_closes_at is null
     or p_closes_at <= p_opens_at
     or p_duration_minutes is null or p_duration_minutes <= 0
     or (p_closes_at - p_opens_at) < make_interval(mins => p_duration_minutes) then
    raise exception 'Invalid exam schedule or duration.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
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
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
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

create or replace function public.admin_delete_exam(p_exam_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_exam public.exams;
begin
  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found or not public.is_staff_for_class(v_exam.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if v_exam.is_published or exists (select 1 from public.attempts a where a.exam_id = p_exam_id) then
    raise exception 'Only draft exams with no attempts can be deleted.'
      using errcode = 'P0001', detail = 'EXAM_LOCKED';
  end if;

  delete from public.exams
   where id = p_exam_id;

  if public.is_admin() then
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
  end if;
end;
$$;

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
  if not public.is_staff_for_class(p_class_id) then
    raise exception 'Staff access required for this class.'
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
      paper_exam_id, student_id, class_id, title, exam_date, status, marks
    )
    values (
      v_exam_id, v_student_id, p_class_id, v_title, p_exam_date, v_status, v_marks
    )
    on conflict (paper_exam_id, student_id) do update
      set class_id = excluded.class_id,
          title = excluded.title,
          exam_date = excluded.exam_date,
          status = excluded.status,
          marks = excluded.marks;

    v_saved_count := v_saved_count + 1;
  end loop;

  if public.is_admin() then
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
  end if;

  return v_exam_id;
end;
$$;

create or replace function public.admin_delete_paper_exam(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before public.paper_exams;
begin
  select *
    into v_before
  from public.paper_exams
  where id = p_id;

  if not found or not public.is_staff_for_class(v_before.class_id) then
    raise exception 'Staff access required for this class.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  delete from public.paper_exams
   where id = p_id;

  if public.is_admin() then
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

-- 6. Admin-only Academic-Year Rollover RPC (single transaction + audit row)
create or replace function public.admin_rollover_academic_year(
  p_source_class_ids uuid[],
  p_target_year integer,
  p_archive_source boolean default true,
  p_student_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src record;
  v_new_class_id uuid;
  v_classes_created integer := 0;
  v_classes_archived integer := 0;
  v_enrollments_created integer := 0;
  v_enr_count integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  if p_target_year is null or p_target_year < 2000 or p_target_year > 2100 then
    raise exception 'Target academic year must be between 2000 and 2100.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  if p_source_class_ids is null or cardinality(p_source_class_ids) = 0 then
    raise exception 'Select at least one class to roll over.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  for v_src in
    select c.id, c.name, c.academic_year, c.is_archived
    from public.classes c
    where c.id = any(p_source_class_ids)
    order by c.name asc
  loop
    select c2.id
      into v_new_class_id
    from public.classes c2
    where c2.name = v_src.name
      and c2.academic_year = p_target_year
    limit 1;

    if v_new_class_id is null then
      insert into public.classes (name, academic_year, is_archived)
      values (v_src.name, p_target_year, false)
      returning id into v_new_class_id;
      v_classes_created := v_classes_created + 1;
    end if;

    with inserted_enr as (
      insert into public.enrollments (class_id, student_id)
      select v_new_class_id, e.student_id
      from public.enrollments e
      join public.profiles p
        on p.id = e.student_id
      where e.class_id = v_src.id
        and p.role = 'student'
        and p.is_active = true
        and (p_student_ids is null or e.student_id = any(p_student_ids))
      on conflict (class_id, student_id) do nothing
      returning 1
    )
    select count(*)::integer into v_enr_count from inserted_enr;
    v_enrollments_created := v_enrollments_created + coalesce(v_enr_count, 0);

    if p_archive_source and not v_src.is_archived then
      update public.classes
         set is_archived = true
       where id = v_src.id;
      v_classes_archived := v_classes_archived + 1;
    end if;
  end loop;

  perform public.write_audit(
    'academic_year.rollover',
    'classes',
    null,
    jsonb_build_object('source_class_ids', p_source_class_ids),
    jsonb_build_object(
      'target_year', p_target_year,
      'archive_source', p_archive_source,
      'classes_created', v_classes_created,
      'classes_archived', v_classes_archived,
      'enrollments_created', v_enrollments_created
    )
  );

  return jsonb_build_object(
    'classes_created', v_classes_created,
    'classes_archived', v_classes_archived,
    'enrollments_created', v_enrollments_created
  );
end;
$$;

revoke execute on function public.admin_rollover_academic_year(uuid[], integer, boolean, uuid[]) from public, anon;
grant execute on function public.admin_rollover_academic_year(uuid[], integer, boolean, uuid[]) to authenticated, service_role;
