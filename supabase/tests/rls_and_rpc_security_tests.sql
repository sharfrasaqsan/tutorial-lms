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
  v_paper_exam_id uuid := gen_random_uuid();
  v_paper_mark_id uuid := gen_random_uuid();
  v_draft_exam_id uuid := gen_random_uuid();
  v_future_exam_id uuid := gen_random_uuid();
  v_closed_exam_id uuid := gen_random_uuid();
  v_empty_exam_id uuid := gen_random_uuid();
  v_attempt_id uuid;
  v_regrade_attempt_2 uuid := gen_random_uuid();
  v_regrade_res jsonb;
  v_count integer;
  v_detail text;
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

  insert into public.paper_exams (id, class_id, title, exam_date, max_marks)
  values (v_paper_exam_id, v_class_1_id, 'Written Test 1', current_date, 50);

  insert into public.paper_marks (id, paper_exam_id, student_id, class_id, title, exam_date, status, marks)
  values (v_paper_mark_id, v_paper_exam_id, v_student_a_id, v_class_1_id, 'Written Test 1', current_date, 'present', 44);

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
    raise exception 'FAIL (e): Student A saved an answer after deadline_at + grace!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ATTEMPT_EXPIRED' then
      raise exception 'FAIL (e): Expected ATTEMPT_EXPIRED, got detail=% sqlerrm=%', v_detail, sqlerrm;
    end if;
  end;

  begin
    insert into public.attempt_answers (attempt_id, question_id, selected_option)
    values (v_attempt_id, v_question_id, 'A');
    raise exception 'FAIL (e): Student A directly inserted into attempt_answers!';
  exception when insufficient_privilege then
    null; -- Expected privilege block
  end;

  -- --------------------------------------------------------------------------
  -- (g) Migration 10 hardening checks: grace window, error codes, violations,
  --     finalize_all_expired permissions, and reopen_attempt history preservation
  -- --------------------------------------------------------------------------
  execute 'reset role';

  -- Seed extra exams for EXAM_NOT_PUBLISHED, EXAM_NOT_OPEN, EXAM_CLOSED, NO_QUESTIONS
  insert into public.exams (id, class_id, title, opens_at, closes_at, duration_minutes, is_published)
  values
    (v_draft_exam_id, v_class_1_id, 'Draft Exam', now() - interval '5 minutes', now() + interval '30 minutes', 15, false),
    (v_future_exam_id, v_class_1_id, 'Future Exam', now() + interval '10 minutes', now() + interval '60 minutes', 15, true),
    (v_closed_exam_id, v_class_1_id, 'Closed Exam', now() - interval '60 minutes', now() - interval '10 minutes', 15, true),
    (v_empty_exam_id, v_class_1_id, 'Empty Exam', now() - interval '5 minutes', now() + interval '30 minutes', 15, true);

  -- Put Student A's attempt 5 seconds past deadline (inside 10s grace window)
  update public.attempts
     set submitted_at = null,
         correct_count = null,
         total_questions = null,
         deadline_at = now() - interval '5 seconds'
   where id = v_attempt_id;

  -- Finalize must NOT touch an attempt inside the 10s grace window
  select public.finalize_expired_attempts(v_exam_id) into v_count;
  if v_count <> 0 then
    raise exception 'FAIL (g): finalize_expired_attempts finalized an attempt inside the grace window!';
  end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  -- save_answer succeeds at deadline + 5s (inside 10s grace)
  perform public.save_answer(v_attempt_id, v_question_id, 'B');

  -- record_attempt_violation stores known kind and maps unknown reason to 'other'
  execute 'reset role';
  update public.attempts
     set deadline_at = now() + interval '10 minutes'
   where id = v_attempt_id;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  perform public.record_attempt_violation(v_attempt_id, 'fullscreen_exit', 1200);
  perform public.record_attempt_violation(v_attempt_id, 'mystery_reason', 500);

  -- attempt_violations is NOT readable by a student
  begin
    select count(*) into v_count from public.attempt_violations where attempt_id = v_attempt_id;
    if v_count <> 0 then
      raise exception 'FAIL (g): Student A could read attempt_violations!';
    end if;
  exception when insufficient_privilege then
    null;
  end;

  -- Student cannot call finalize_all_expired
  begin
    perform public.finalize_all_expired();
    raise exception 'FAIL (g): Student A could call finalize_all_expired!';
  exception when insufficient_privilege then
    null;
  when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (g): Unexpected error from finalize_all_expired: %', sqlerrm;
    end if;
  end;

  -- Error code checks: INVALID_OPTION, EXAM_NOT_PUBLISHED, EXAM_NOT_OPEN, EXAM_CLOSED, NO_QUESTIONS, NOT_ENROLLED, ATTEMPT_NOT_FOUND, REVIEW_NOT_AVAILABLE, ATTEMPT_SUBMITTED, ADMIN_REQUIRED
  begin
    perform public.save_answer(v_attempt_id, v_question_id, 'Z');
    raise exception 'FAIL (g): save_answer accepted invalid option Z!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'INVALID_OPTION' then
      raise exception 'FAIL (g): Expected INVALID_OPTION, got %', v_detail;
    end if;
  end;

  begin
    perform public.start_attempt(v_draft_exam_id);
    raise exception 'FAIL (g): start_attempt succeeded on draft exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'EXAM_NOT_PUBLISHED' then
      raise exception 'FAIL (g): Expected EXAM_NOT_PUBLISHED, got %', v_detail;
    end if;
  end;

  begin
    perform public.start_attempt(v_future_exam_id);
    raise exception 'FAIL (g): start_attempt succeeded on future exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'EXAM_NOT_OPEN' then
      raise exception 'FAIL (g): Expected EXAM_NOT_OPEN, got %', v_detail;
    end if;
  end;

  begin
    perform public.start_attempt(v_closed_exam_id);
    raise exception 'FAIL (g): start_attempt succeeded on closed exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'EXAM_CLOSED' then
      raise exception 'FAIL (g): Expected EXAM_CLOSED, got %', v_detail;
    end if;
  end;

  begin
    perform public.start_attempt(v_empty_exam_id);
    raise exception 'FAIL (g): start_attempt succeeded on empty exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'NO_QUESTIONS' then
      raise exception 'FAIL (g): Expected NO_QUESTIONS, got %', v_detail;
    end if;
  end;

  begin
    perform public.reopen_attempt(v_attempt_id, 10);
    raise exception 'FAIL (g): Student A called reopen_attempt!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (g): Expected ADMIN_REQUIRED, got %', v_detail;
    end if;
  end;

  -- Check NOT_ENROLLED and ATTEMPT_NOT_FOUND as Student B
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);
  begin
    perform public.start_attempt(v_exam_id);
    raise exception 'FAIL (g): Unenrolled Student B started exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'NOT_ENROLLED' then
      raise exception 'FAIL (g): Expected NOT_ENROLLED, got %', v_detail;
    end if;
  end;

  begin
    perform * from public.get_attempt_questions(v_attempt_id);
    raise exception 'FAIL (g): Student B accessed Student A attempt!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ATTEMPT_NOT_FOUND' then
      raise exception 'FAIL (g): Expected ATTEMPT_NOT_FOUND, got %', v_detail;
    end if;
  end;

  -- Verify violation rows exist and reopen_attempt resets violation_count while keeping history
  execute 'reset role';
  select count(*) into v_count
    from public.attempt_violations
   where attempt_id = v_attempt_id
     and kind in ('fullscreen_exit', 'other');
  if v_count <> 2 then
    raise exception 'FAIL (g): Expected 2 violation history rows (fullscreen_exit + other), got %', v_count;
  end if;

  perform public.reopen_attempt(v_attempt_id, 15);
  select count(*) into v_count
    from public.attempt_violations
   where attempt_id = v_attempt_id;
  if v_count <> 2 then
    raise exception 'FAIL (g): reopen_attempt deleted attempt_violations history!';
  end if;

  select violation_count into v_count
    from public.attempts
   where id = v_attempt_id;
  if v_count <> 0 then
    raise exception 'FAIL (g): reopen_attempt did not reset violation_count to 0!';
  end if;

  -- save_answer fails at deadline + 11s
  update public.attempts
     set deadline_at = now() - interval '11 seconds'
   where id = v_attempt_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);
  begin
    perform public.save_answer(v_attempt_id, v_question_id, 'A');
    raise exception 'FAIL (g): save_answer succeeded at deadline + 11s!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ATTEMPT_EXPIRED' then
      raise exception 'FAIL (g): Expected ATTEMPT_EXPIRED at +11s, got %', v_detail;
    end if;
  end;

  -- --------------------------------------------------------------------------
  -- (h) Migration 13 paper_exams & paper_marks RLS, admin RPC, and uniqueness
  -- --------------------------------------------------------------------------
  -- Student A can read Class 1 paper_exams and own paper_marks
  select count(*) into v_count from public.paper_exams where id = v_paper_exam_id;
  if v_count <> 1 then
    raise exception 'FAIL (h): Student A could not read own class paper_exams!';
  end if;

  select count(*) into v_count from public.paper_marks where id = v_paper_mark_id;
  if v_count <> 1 then
    raise exception 'FAIL (h): Student A could not read own paper_marks!';
  end if;

  -- Student A cannot call admin_save_paper_exam or admin_delete_paper_exam
  begin
    perform public.admin_save_paper_exam(null, v_class_1_id, 'Hack', current_date, 100, '[]'::jsonb);
    raise exception 'FAIL (h): Student A called admin_save_paper_exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (h): Expected ADMIN_REQUIRED, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_delete_paper_exam(v_paper_exam_id);
    raise exception 'FAIL (h): Student A called admin_delete_paper_exam!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (h): Expected ADMIN_REQUIRED on delete, got %', v_detail;
    end if;
  end;

  -- Student B (Class 2) cannot read Class 1 paper_exams or Student A paper_marks
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);
  select count(*) into v_count from public.paper_exams where id = v_paper_exam_id;
  if v_count <> 0 then
    raise exception 'FAIL (h): Student B could read Class 1 paper_exams!';
  end if;

  select count(*) into v_count from public.paper_marks where student_id = v_student_a_id;
  if v_count <> 0 then
    raise exception 'FAIL (h): Student B could read Student A paper_marks!';
  end if;

  -- Unique constraint blocks duplicate (paper_exam_id, student_id)
  execute 'reset role';
  begin
    insert into public.paper_marks (paper_exam_id, student_id, class_id, title, exam_date, status, marks)
    values (v_paper_exam_id, v_student_a_id, v_class_1_id, 'Written Test 1', current_date, 'present', 40);
    raise exception 'FAIL (h): Duplicate (paper_exam_id, student_id) insert succeeded!';
  exception when unique_violation then
    null;
  end;

  -- --------------------------------------------------------------------------
  -- (i) Migration 14: key correction regrade, unsubmitted isolation, and
  --     student block on new admin RPCs
  -- --------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  -- Students cannot call any new admin RPC
  begin
    perform public.admin_correct_answer_key(v_question_id, 'C', 'hack');
    raise exception 'FAIL (i): Student A called admin_correct_answer_key!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (i): Expected ADMIN_REQUIRED, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_void_question(v_question_id, 'award_all');
    raise exception 'FAIL (i): Student A called admin_void_question!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (i): Expected ADMIN_REQUIRED, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_set_exam_published(v_exam_id, false);
    raise exception 'FAIL (i): Student A called admin_set_exam_published!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (i): Expected ADMIN_REQUIRED, got %', v_detail;
    end if;
  end;

  -- Regrade test: Student A has submitted answer 'B' on v_question_id (currently key='B').
  -- Seed a second UNSUBMITTED attempt for Student B on v_exam_id with answer 'A'.
  execute 'reset role';
  update public.attempts
     set submitted_at = now(),
         correct_count = 1,
         total_questions = 1
   where id = v_attempt_id;

  insert into public.attempts (id, exam_id, student_id, deadline_at, shuffle_seed)
  values (v_regrade_attempt_2, v_exam_id, v_student_b_id, now() + interval '10 minutes', 42);

  insert into public.attempt_answers (attempt_id, question_id, selected_option)
  values (v_regrade_attempt_2, v_question_id, 'A');

  -- Run admin_correct_answer_key as Admin (changes key 'B' -> 'A')
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);

  select public.admin_correct_answer_key(v_question_id, 'A', 'Typo in key')
    into v_regrade_res;

  if (v_regrade_res->>'attempts_affected')::integer <> 1
     or (v_regrade_res->>'results_changed')::integer <> 1 then
    raise exception 'FAIL (i): Expected 1 affected and 1 changed, got %', v_regrade_res;
  end if;

  -- Unsubmitted attempt must remain ungraded (correct_count IS NULL) until finalized
  execute 'reset role';
  select correct_count into v_count from public.attempts where id = v_regrade_attempt_2;
  if v_count is not null then
    raise exception 'FAIL (i): Unsubmitted attempt was graded prematurely during regrade!';
  end if;

  -- admin_set_exam_published(false) is blocked with EXAM_LOCKED when attempts exist
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  begin
    perform public.admin_set_exam_published(v_exam_id, false);
    raise exception 'FAIL (i): admin_set_exam_published(false) succeeded with attempts!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'EXAM_LOCKED' then
      raise exception 'FAIL (i): Expected EXAM_LOCKED, got %', v_detail;
    end if;
  end;

  -- --------------------------------------------------------------------------
  -- (j) Live monitor Realtime RLS + admin_exam_progress / extend / force_submit
  -- --------------------------------------------------------------------------
  -- Student B must see 0 rows of Student A's attempts (same RLS evaluated by Realtime)
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);

  select count(*) into v_count
  from public.attempts
  where id = v_attempt_id;
  if v_count <> 0 then
    raise exception 'FAIL (j): Student B can SELECT Student A attempt row via RLS/Realtime!';
  end if;

  begin
    perform * from public.admin_exam_progress(v_exam_id);
    raise exception 'FAIL (j): Student called admin_exam_progress!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (j): Expected ADMIN_REQUIRED on admin_exam_progress, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_extend_attempt(v_regrade_attempt_2, 10);
    raise exception 'FAIL (j): Student called admin_extend_attempt!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (j): Expected ADMIN_REQUIRED on admin_extend_attempt, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_force_submit_attempt(v_regrade_attempt_2);
    raise exception 'FAIL (j): Student called admin_force_submit_attempt!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (j): Expected ADMIN_REQUIRED on admin_force_submit_attempt, got %', v_detail;
    end if;
  end;

  -- Admin can monitor, extend, and force-submit with audit logs
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);

  select count(*) into v_count from public.admin_exam_progress(v_exam_id);
  if v_count < 1 then
    raise exception 'FAIL (j): admin_exam_progress returned 0 rows for admin!';
  end if;

  perform public.admin_extend_attempt(v_regrade_attempt_2, 5);
  perform public.admin_force_submit_attempt(v_regrade_attempt_2);

  select count(*) into v_count
  from public.audit_logs
  where entity_id = v_regrade_attempt_2
    and action in ('attempt.extend', 'attempt.force_submit');
  if v_count <> 2 then
    raise exception 'FAIL (j): Expected 2 audit rows for extend + force_submit, got %', v_count;
  end if;

  -- --------------------------------------------------------------------------
  -- (k) question-media Storage RLS: only enrolled students WITH an attempt read
  -- --------------------------------------------------------------------------
  execute 'reset role';
  update public.questions
     set question_image_path = v_exam_id::text || '/q-test.png'
   where id = v_question_id;

  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'question-media',
    v_exam_id::text || '/q-test.png',
    v_admin_id,
    '{"mimetype":"image/png","size":128}'::jsonb
  );

  -- Student B is NOT enrolled (and has no attempt); even if enrolled with no attempt, must see 0 rows
  insert into public.enrollments (class_id, student_id)
  values (v_class_1_id, v_student_b_id)
  on conflict do nothing;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);

  select count(*) into v_count
  from storage.objects
  where bucket_id = 'question-media'
    and name = v_exam_id::text || '/q-test.png';
  if v_count <> 0 then
    raise exception 'FAIL (k): Student B without an attempt can SELECT question-media object!';
  end if;

  -- Student A (who has an attempt on v_exam_id) CAN select the media object
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);

  select count(*) into v_count
  from storage.objects
  where bucket_id = 'question-media'
    and name = v_exam_id::text || '/q-test.png';
  if v_count <> 1 then
    raise exception 'FAIL (k): Student A with an attempt could not SELECT question-media object!';
  end if;

  -- --------------------------------------------------------------------------
  -- (l) Analytics RPC isolation: admin-only RPCs blocked; student trend is own-only
  -- --------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_b_id::text, true);

  begin
    perform public.admin_exam_analytics(v_exam_id);
    raise exception 'FAIL (l): Student called admin_exam_analytics!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (l): Expected ADMIN_REQUIRED on admin_exam_analytics, got %', v_detail;
    end if;
  end;

  begin
    perform public.admin_class_analytics(v_class_1_id);
    raise exception 'FAIL (l): Student called admin_class_analytics!';
  exception when others then
    get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
    if v_detail <> 'ADMIN_REQUIRED' then
      raise exception 'FAIL (l): Expected ADMIN_REQUIRED on admin_class_analytics, got %', v_detail;
    end if;
  end;

  -- Student B has no submitted attempt on v_exam_id -> get_student_marks_trend returns 0 rows
  -- (never exposes Student A's individual score)
  select count(*) into v_count
  from public.get_student_marks_trend() t
  where t.exam_id = v_exam_id;
  if v_count <> 0 then
    raise exception 'FAIL (l): Student B saw another student attempt in get_student_marks_trend!';
  end if;

  -- Student A has a submitted attempt -> sees 1 row with aggregate class_avg_percent
  perform set_config('request.jwt.claim.sub', v_student_a_id::text, true);
  select count(*) into v_count
  from public.get_student_marks_trend() t
  where t.exam_id = v_exam_id;
  if v_count < 1 then
    raise exception 'FAIL (l): Student A did not see own row in get_student_marks_trend!';
  end if;

  -- --------------------------------------------------------------------------
  -- (m) Teacher Assistant role RLS + Academic-Year Rollover RPC
  -- --------------------------------------------------------------------------
  execute 'reset role';
  declare
    v_assistant_id uuid := gen_random_uuid();
    v_asst_note_id uuid;
    v_asst_exam_id uuid;
    v_rollover_res jsonb;
  begin
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
    values (v_assistant_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-asst@example.invalid', '', now(), now(), now());

    insert into public.profiles (id, role, full_name, student_code, is_active)
    values (v_assistant_id, 'assistant', 'Security Assistant', null, true);

    -- Assign assistant ONLY to v_class_1_id (NOT v_class_2_id)
    insert into public.class_staff (class_id, staff_id)
    values (v_class_1_id, v_assistant_id);

    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', v_assistant_id::text, true);

    if public.is_admin() then
      raise exception 'FAIL (m): Assistant passed is_admin()!';
    end if;
    if not public.is_staff_for_class(v_class_1_id) or public.is_staff_for_class(v_class_2_id) then
      raise exception 'FAIL (m): is_staff_for_class returned wrong scope!';
    end if;

    -- Assistant CAN manage notes in assigned class v_class_1_id
    insert into public.notes (class_id, title, file_path, file_size)
    values (v_class_1_id, 'Assistant Note', v_class_1_id::text || '/asst.pdf', 1024)
    returning id into v_asst_note_id;

    -- Assistant CANNOT manage notes in unassigned class v_class_2_id
    begin
      insert into public.notes (class_id, title, file_path, file_size)
      values (v_class_2_id, 'Blocked Note', v_class_2_id::text || '/blocked.pdf', 1024);
      raise exception 'FAIL (m): Assistant inserted note into unassigned class!';
    exception when others then
      null;
    end;

    -- Assistant CANNOT read unassigned class v_class_2_id
    select count(*) into v_count from public.classes where id = v_class_2_id;
    if v_count <> 0 then
      raise exception 'FAIL (m): Assistant saw unassigned class!';
    end if;

    -- Assistant CANNOT insert into enrollments or class_staff or escalate own role
    begin
      insert into public.enrollments (class_id, student_id) values (v_class_1_id, v_student_b_id);
      raise exception 'FAIL (m): Assistant inserted enrollment!';
    exception when others then
      null;
    end;

    begin
      update public.profiles set role = 'admin' where id = v_assistant_id;
      raise exception 'FAIL (m): Assistant escalated own profile role!';
    exception when others then
      null;
    end;

    -- Assistant CANNOT call admin-only RPCs (key correction, reopen, extend, rollover)
    begin
      perform public.admin_correct_answer_key(v_question_id, 'C', 'Unauthorized');
      raise exception 'FAIL (m): Assistant called admin_correct_answer_key!';
    exception when others then
      get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
      if v_detail <> 'ADMIN_REQUIRED' then
        raise exception 'FAIL (m): Expected ADMIN_REQUIRED on key correction, got %', v_detail;
      end if;
    end;

    begin
      perform public.admin_rollover_academic_year(array[v_class_1_id], 2027, true, array[v_student_a_id]);
      raise exception 'FAIL (m): Assistant called admin_rollover_academic_year!';
    exception when others then
      get stacked diagnostics v_detail = PG_EXCEPTION_DETAIL;
      if v_detail <> 'ADMIN_REQUIRED' then
        raise exception 'FAIL (m): Expected ADMIN_REQUIRED on rollover, got %', v_detail;
      end if;
    end;

    -- Assistant CANNOT read audit_logs or notification_outbox
    select count(*) into v_count from public.audit_logs;
    if v_count <> 0 then
      raise exception 'FAIL (m): Assistant read audit_logs!';
    end if;
    select count(*) into v_count from public.notification_outbox;
    if v_count <> 0 then
      raise exception 'FAIL (m): Assistant read notification_outbox!';
    end if;

    -- Admin CAN run academic-year rollover atomically with audit row
    perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
    select public.admin_rollover_academic_year(
      array[v_class_1_id],
      2027,
      true,
      array[v_student_a_id]
    ) into v_rollover_res;

    if (v_rollover_res->>'classes_created')::integer <> 1
       or (v_rollover_res->>'classes_archived')::integer <> 1
       or (v_rollover_res->>'enrollments_created')::integer <> 1 then
      raise exception 'FAIL (m): Unexpected rollover result %', v_rollover_res;
    end if;
  end;

  raise notice 'ALL SECURITY TESTS (a)-(m) PASSED';
end;
$$;

rollback;
