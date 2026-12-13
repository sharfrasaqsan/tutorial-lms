-- ============================================================================
-- Migration 02: Security Helpers, Profile Guard Trigger, and RLS Policies
-- All policies target `authenticated` and wrap auth/helper calls in `(select ...)`
-- so Postgres evaluates them once per statement (InitPlan).
-- ============================================================================

-- 1. ROLE HELPERS
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

create or replace function public.is_active_student()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'
      and p.is_active = true
  );
$$;

revoke execute on function public.is_active_student() from public, anon;
grant execute on function public.is_active_student() to authenticated, service_role;

-- 2. DEFENSE-IN-DEPTH TRIGGER: PREVENT NON-ADMIN ROLE / CODE ESCALATION
create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.student_code is distinct from old.student_code
     or new.is_active is distinct from old.is_active then
    raise exception 'Non-admin users cannot modify role, student_code, or is_active.';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_profile_privileged_columns() from public, anon, authenticated;

create trigger profiles_guard_privileged_columns
  before update on public.profiles
  for each row
  execute function public.guard_profile_privileged_columns();

-- ============================================================================
-- 3. ROW LEVEL SECURITY POLICIES
-- ============================================================================

-- PROFILES: user reads own row; admin reads and writes all. Students have no write access.
create policy profiles_select_own_or_admin
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select public.is_admin())
  );

create policy profiles_admin_insert
  on public.profiles
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy profiles_admin_update
  on public.profiles
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy profiles_admin_delete
  on public.profiles
  for delete
  to authenticated
  using ((select public.is_admin()));

-- CLASSES: admin full access; active student reads only classes they are enrolled in.
create policy classes_select_enrolled_or_admin
  on public.classes
  for select
  to authenticated
  using (
    (select public.is_admin())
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

create policy classes_admin_insert
  on public.classes
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy classes_admin_update
  on public.classes
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy classes_admin_delete
  on public.classes
  for delete
  to authenticated
  using ((select public.is_admin()));

-- ENROLLMENTS: admin full access; active student reads only their own enrollments.
create policy enrollments_select_own_or_admin
  on public.enrollments
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.is_active_student())
      and student_id = (select auth.uid())
    )
  );

create policy enrollments_admin_insert
  on public.enrollments
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy enrollments_admin_update
  on public.enrollments
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy enrollments_admin_delete
  on public.enrollments
  for delete
  to authenticated
  using ((select public.is_admin()));

-- NOTES: admin full access; active student reads only notes for enrolled classes.
create policy notes_select_enrolled_or_admin
  on public.notes
  for select
  to authenticated
  using (
    (select public.is_admin())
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

create policy notes_admin_insert
  on public.notes
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy notes_admin_update
  on public.notes
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy notes_admin_delete
  on public.notes
  for delete
  to authenticated
  using ((select public.is_admin()));

-- EXAMS: admin full access; active student reads only published exams of enrolled classes.
create policy exams_select_published_enrolled_or_admin
  on public.exams
  for select
  to authenticated
  using (
    (select public.is_admin())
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

create policy exams_admin_insert
  on public.exams
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy exams_admin_update
  on public.exams
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy exams_admin_delete
  on public.exams
  for delete
  to authenticated
  using ((select public.is_admin()));

-- QUESTIONS: admin full access; students have NO direct select (RPC access only).
create policy questions_admin_all
  on public.questions
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- QUESTION KEYS: admin only; students NEVER have direct access.
create policy question_keys_admin_all
  on public.question_keys
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ATTEMPTS: admin full access; active student reads own attempts only (writes via RPC only).
create policy attempts_select_own_or_admin
  on public.attempts
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.is_active_student())
      and student_id = (select auth.uid())
    )
  );

create policy attempts_admin_insert
  on public.attempts
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy attempts_admin_update
  on public.attempts
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy attempts_admin_delete
  on public.attempts
  for delete
  to authenticated
  using ((select public.is_admin()));

-- ATTEMPT ANSWERS: admin read; active student reads own answers; NO direct writes (RPC only).
create policy attempt_answers_select_own_or_admin
  on public.attempt_answers
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.is_active_student())
      and exists (
        select 1
        from public.attempts a
        where a.id = attempt_answers.attempt_id
          and a.student_id = (select auth.uid())
      )
    )
  );

-- PAPER MARKS: admin full access; active student reads own paper marks only.
create policy paper_marks_select_own_or_admin
  on public.paper_marks
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.is_active_student())
      and student_id = (select auth.uid())
    )
  );

create policy paper_marks_admin_insert
  on public.paper_marks
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy paper_marks_admin_update
  on public.paper_marks
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy paper_marks_admin_delete
  on public.paper_marks
  for delete
  to authenticated
  using ((select public.is_admin()));

-- STUDENT CODE COUNTERS: admin only.
create policy student_code_counters_admin_all
  on public.student_code_counters
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
