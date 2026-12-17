-- ============================================================================
-- Optional Performance Benchmark Seed (Staging / Local ONLY — NEVER run on prod)
-- Generates: 40 classes, 1,000 students, 200 exams, and 20,000 attempts.
-- ============================================================================

begin;

do $$
declare
  v_class_ids uuid[];
  v_student_ids uuid[];
  v_exam_ids uuid[];
  i integer;
  v_uid uuid;
begin
  -- 1. 40 classes
  select array_agg(id) into v_class_ids from (
    insert into public.classes (name, academic_year)
    select 'Bench Class ' || g, 2026
    from generate_series(1, 40) as g
    returning id
  ) c;

  -- 2. 1,000 students
  v_student_ids := array[]::uuid[];
  for i in 1..1000 loop
    v_uid := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
    values (
      v_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'b26-' || lpad(i::text, 4, '0') || '@students.invalid',
      '',
      now(),
      now(),
      now()
    );
    insert into public.profiles (id, role, full_name, student_code, is_active)
    values (v_uid, 'student', 'Benchmark Student ' || i, 'B26-' || lpad(i::text, 4, '0'), true);
    v_student_ids := array_append(v_student_ids, v_uid);
  end loop;

  -- Enroll each student in 2 classes
  insert into public.enrollments (class_id, student_id)
  select v_class_ids[1 + ((g - 1) % 40)], v_student_ids[g]
  from generate_series(1, 1000) as g
  on conflict do nothing;

  -- 3. 200 exams
  select array_agg(id) into v_exam_ids from (
    insert into public.exams (class_id, title, opens_at, closes_at, duration_minutes, is_published)
    select
      v_class_ids[1 + ((g - 1) % 40)],
      'Benchmark Exam ' || g,
      now() - interval '2 days',
      now() + interval '2 days',
      30,
      true
    from generate_series(1, 200) as g
    returning id
  ) e;

  -- 4. 20,000 attempts (100 per exam)
  insert into public.attempts (exam_id, student_id, started_at, deadline_at, submitted_at, correct_count, total_questions, shuffle_seed)
  select
    v_exam_ids[1 + ((g - 1) % 200)],
    v_student_ids[1 + ((g - 1) % 1000)],
    now() - interval '1 hour',
    now() - interval '30 minutes',
    now() - interval '35 minutes',
    (g % 20),
    20,
    g
  from generate_series(1, 20000) as g
  on conflict do nothing;
end
$$;

commit;
