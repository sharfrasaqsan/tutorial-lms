-- ============================================================================
-- Security Proof Script: RLS Policies & Exam RPCs (a) through (f)
--
-- How to run:
--   Paste into Supabase Dashboard -> SQL Editor and click "Run".
--   Everything runs inside a transaction and rolls back at the end, leaving
--   your database completely clean.
-- ============================================================================

begin;

do $$
declare
  v_admin_id uuid := gen_random_uuid();
  v_student_a_id uuid := gen_random_uuid();
  v_student_b_id uuid := gen_random_uuid();
  v_class_1_id uuid := gen_random_uuid();
  v_class_2_id uuid := gen_random_uuid();
  v_exam_id uuid := gen_random_uuid();
  v_question_id uuid := gen_random_uuid();
  v_note_id uuid := gen_random_uuid();
  v_paper_mark_id uuid := gen_random_uuid();
  v_attempt_id uuid;
  v_count integer;
begin
  -- --------------------------------------------------------------------------
  -- 0. Seed isolated test fixtures as superuser/postgres
  -- --------------------------------------------------------------------------
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  values
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-admin@example.invalid', '', now(), now(), now()),
    (v_student_a_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's99-901@students.invalid', '', now(), now(), now()),
    (v_student_b_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's99-902@students.invalid', '', now(), now(), now());

  insert into public.profiles (id, role, full_name, student_code, is_active)
  values
    (v_admin_id, 'admin', 'Test Owner', null, true),
    (v_student_a_id, 'student', 'Student Alpha', 'S99-901', true),
    (v_student_b_id, 'student', 'Student Beta', 'S99-902', true);

  insert into public.classes (id, name, academic_year)
  values
    (v_class_1_id, 'Security Test Class 1', 2099),
    (v_class_2_id, 'Security Test Class 2', 2099);

  -- Student A is in Class 1; Student B is ONLY in Class 2
  insert into public.enrollments (class_id, student_id)
  values
    (v_class_1_id, v_student_a_id),
    (v_class_2_id, v_student_b_id);

  insert into public.notes (id, class_id, title, file_path, file_size)
  values (v_note_id, v_class_1_id, 'Secret Class 1 Note', 'notes/' || v_class_1_id || '/secret.pdf', 1024);

  insert into public.paper_marks (id, student_id, class_id, title, exam_date, marks)
  values (v_paper_mark_id, v_student_a_id, v_class_1_id, 'Written Test 1', current_date, 88.5);

  insert into public.exams (id, class_id, title, opens_at, closes_at, duration_minutes, is_published)
  values (v_exam_id, v_class_1_id, 'Open Security Exam', now() - interval '10 minutes', now() + interval '50 minutes', 30, true);

  insert into public.questions (id, exam_id, position, question_text, option_a, option_b, option_c, option_d)
  values (v_question_id, v_exam_id, 1, 'What is 2+2?', '3', '4', '5', '6');

  insert into public.question_keys (question_id, correct_option)
  values (v_question_id, 'B');

  -- --------------------------------------------------------------------------
  -- Switch into Student A's authenticated session
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);
  execute 'set local role authenticated';

  -- Start attempt for Student A
  select (public.start_attempt(v_exam_id)).id into v_attempt_id;
  if v_attempt_id is null then
    raise exception 'FAIL: Student A could not start attempt.';
  end if;

  -- (a) Student cannot read correct answers during an open exam
  select count(*) into v_count from public.question_keys where question_id = v_question_id;
  if v_count <> 0 then
    raise exception 'FAIL (a): Student A could SELECT from question_keys!';
  end if;

  select count(*) into v_count from public.questions where id = v_question_id;
  if v_count <> 0 then
    raise exception 'FAIL (a): Student A could directly SELECT from questions!';
  end if;

  begin
    perform * from public.get_attempt_review(v_attempt_id);
    raise exception 'FAIL (a): get_attempt_review succeeded before exam closes_at!';
  exception when others then
    if position('after the exam closes' in sqlerrm) = 0 then
      raise exception 'FAIL (a): Unexpected error from get_attempt_review: %', sqlerrm;
    end if;
  end;

  -- (f) Student cannot call admin-only functions
  if public.is_admin() then
    raise exception 'FAIL (f): is_admin() returned true for a student!';
  end if;

  begin
    perform public.next_student_code(2099);
    raise exception 'FAIL (f): Student A could call next_student_code!';
  exception when others then
    if position('administrator' in sqlerrm) = 0 then
      raise exception 'FAIL (f): Unexpected error from next_student_code: %', sqlerrm;
    end if;
  end;

  begin
    perform public.reopen_attempt(v_attempt_id, 15);
    raise exception 'FAIL (f): Student A could call reopen_attempt!';
  exception when others then
    if position('Admin access required' in sqlerrm) = 0 then
      raise exception 'FAIL (f): Unexpected error from reopen_attempt: %', sqlerrm;
    end if;
  end;

  begin
    perform public.admin_save_exam_question(v_exam_id, null, 'Q', '1', '2', '3', '4', 'A');
    raise exception 'FAIL (f): Student A could call admin_save_exam_question!';
  exception when others then
    if position('Admin access required' in sqlerrm) = 0 then
      raise exception 'FAIL (f): Unexpected error from admin_save_exam_question: %', sqlerrm;
    end if;
  end;

  -- --------------------------------------------------------------------------
  -- Switch into Student B's authenticated session (NOT enrolled in Class 1)
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);

  -- (b) Student B cannot read Student A's data
  select count(*) into v_count from public.profiles where id = v_student_a_id;
  if v_count <> 0 then
    raise exception 'FAIL (b): Student B could read Student A profile!';
  end if;

  select count(*) into v_count from public.attempts where student_id = v_student_a_id;
  if v_count <> 0 then
    raise exception 'FAIL (b): Student B could read Student A attempts!';
  end if;

  select count(*) into v_count from public.paper_marks where student_id = v_student_a_id;
  if v_count <> 0 then
    raise exception 'FAIL (b): Student B could read Student A paper_marks!';
  end if;

  begin
    perform * from public.get_attempt_questions(v_attempt_id);
    raise exception 'FAIL (b): Student B could read Student A attempt questions!';
  exception when others then
    if position('access denied' in sqlerrm) = 0 then
      raise exception 'FAIL (b): Unexpected error: %', sqlerrm;
    end if;
  end;

  begin
    perform public.save_answer(v_attempt_id, v_question_id, 'B');
    raise exception 'FAIL (b): Student B could save_answer on Student A attempt!';
  exception when others then
    if position('access denied' in sqlerrm) = 0 then
      raise exception 'FAIL (b): Unexpected error: %', sqlerrm;
    end if;
  end;

  -- (c) Student B cannot read notes, classes, or exams of Class 1
  select count(*) into v_count from public.notes where id = v_note_id;
  if v_count <> 0 then
    raise exception 'FAIL (c): Student B could read notes of Class 1!';
  end if;

  select count(*) into v_count from public.classes where id = v_class_1_id;
  if v_count <> 0 then
    raise exception 'FAIL (c): Student B could read Class 1!';
  end if;

  select count(*) into v_count from public.exams where id = v_exam_id;
  if v_count <> 0 then
    raise exception 'FAIL (c): Student B could read Class 1 exam!';
  end if;

  select count(*) into v_count from public.get_published_exam_question_counts(array[v_exam_id]);
  if v_count <> 0 then
    raise exception 'FAIL (c): Student B could read question count of Class 1 exam!';
  end if;

  -- --------------------------------------------------------------------------
  -- Switch back to Student A to test (d) second attempt & (e) expired deadline
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  -- Submit Student A's attempt
  perform public.save_answer(v_attempt_id, v_question_id, 'B');
  perform public.submit_attempt(v_attempt_id);

  -- (d) Student A cannot start a second attempt
  begin
    perform public.start_attempt(v_exam_id);
    raise exception 'FAIL (d): Student A started a second attempt!';
  exception when others then
    if position('already submitted' in sqlerrm) = 0 then
      raise exception 'FAIL (d): Unexpected error from start_attempt: %', sqlerrm;
    end if;
  end;

  begin
    insert into public.attempts (exam_id, student_id, deadline_at, shuffle_seed)
    values (v_exam_id, v_student_a_id, now() + interval '10 minutes', 123);
    raise exception 'FAIL (d): Student A directly inserted an attempt!';
  exception when insufficient_privilege then
    null; -- Expected RLS block
  end;

  -- (e) Force deadline_at into the past as postgres, then test save_answer as Student A
  execute 'reset role';
  update public.attempts
     set submitted_at = null,
         correct_count = null,
         total_questions = null,
         deadline_at = now() - interval '10 seconds'
   where id = v_attempt_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  begin
    perform public.save_answer(v_attempt_id, v_question_id, 'A');
    raise exception 'FAIL (e): Student A saved an answer after deadline_at!';
  exception when others then
    if position('deadline has passed' in sqlerrm) = 0 then
      raise exception 'FAIL (e): Unexpected error from save_answer: %', sqlerrm;
    end if;
  end;

  begin
    insert into public.attempt_answers (attempt_id, question_id, selected_option)
    values (v_attempt_id, v_question_id, 'A');
    raise exception 'FAIL (e): Student A directly inserted into attempt_answers!';
  exception when insufficient_privilege then
    null; -- Expected privilege block
  end;

  raise notice 'ALL SECURITY TESTS (a)-(f) PASSED';
end;
$$;

rollback;
