-- ============================================================================
-- Migration 05: Transactional Admin Question Management RPCs
-- Ensures questions and question_keys are always written/replaced/renumbered
-- together in one atomic transaction, and enforces draft + no-attempts locks.
-- ============================================================================

-- 1. Create or update a single question and its answer key in one transaction
create or replace function public.admin_save_exam_question(
  p_exam_id uuid,
  p_question_id uuid,
  p_question_text text,
  p_option_a text,
  p_option_b text,
  p_option_c text,
  p_option_d text,
  p_correct_option text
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
    raise exception 'Admin access required.';
  end if;

  if p_correct_option is null or p_correct_option not in ('A', 'B', 'C', 'D') then
    raise exception 'Correct option must be A, B, C, or D.';
  end if;

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'Exam not found.';
  end if;

  select exists (
    select 1 from public.attempts a where a.exam_id = p_exam_id
  ) into v_has_attempts;

  if v_has_attempts then
    raise exception 'Questions cannot be modified because students have already started or submitted attempts.';
  end if;

  if v_exam.is_published then
    raise exception 'Questions can only be added or edited while the exam is a draft.';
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
      option_d
    )
    values (
      p_exam_id,
      v_next_pos,
      btrim(p_question_text),
      btrim(p_option_a),
      btrim(p_option_b),
      btrim(p_option_c),
      btrim(p_option_d)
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
           option_d = btrim(p_option_d)
     where id = p_question_id
       and exam_id = p_exam_id
    returning id into v_saved_id;

    if not found then
      raise exception 'Question not found in this exam.';
    end if;

    insert into public.question_keys (question_id, correct_option)
    values (v_saved_id, p_correct_option)
    on conflict (question_id) do update
      set correct_option = excluded.correct_option;
  end if;

  return v_saved_id;
end;
$$;

revoke execute on function public.admin_save_exam_question(uuid, uuid, text, text, text, text, text, text) from PUBLIC, anon;
grant execute on function public.admin_save_exam_question(uuid, uuid, text, text, text, text, text, text) to authenticated, service_role;

-- 2. Delete a single question and renumber remaining positions 1..N atomically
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
  if not public.is_admin() then
    raise exception 'Admin access required.';
  end if;

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'Exam not found.';
  end if;

  select exists (
    select 1 from public.attempts a where a.exam_id = p_exam_id
  ) into v_has_attempts;

  if v_has_attempts then
    raise exception 'Questions cannot be deleted because students have already started or submitted attempts.';
  end if;

  if v_exam.is_published then
    raise exception 'Questions can only be deleted while the exam is a draft.';
  end if;

  set constraints public.questions_exam_position_unique deferred;

  delete from public.questions
   where id = p_question_id
     and exam_id = p_exam_id;

  if not found then
    raise exception 'Question not found in this exam.';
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

revoke execute on function public.admin_delete_exam_question(uuid, uuid) from PUBLIC, anon;
grant execute on function public.admin_delete_exam_question(uuid, uuid) to authenticated, service_role;

-- 3. Bulk import questions + question_keys in a single transaction
-- p_mode: 'replace' (replace all existing questions) or 'append' (add to existing)
-- p_questions: JSON array of { question_text, option_a, option_b, option_c, option_d, correct_option }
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
  if not public.is_admin() then
    raise exception 'Admin access required.';
  end if;

  if p_mode is null or p_mode not in ('replace', 'append') then
    raise exception 'Import mode must be replace or append.';
  end if;

  if p_questions is null or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'Provide at least one valid question to import.';
  end if;

  select *
    into v_exam
  from public.exams e
  where e.id = p_exam_id
  for update;

  if not found then
    raise exception 'Exam not found.';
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
      exam_id,
      position,
      question_text,
      option_a,
      option_b,
      option_c,
      option_d
    )
    values (
      p_exam_id,
      v_start_pos + v_idx,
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

revoke execute on function public.admin_import_exam_questions(uuid, text, jsonb) from PUBLIC, anon;
grant execute on function public.admin_import_exam_questions(uuid, text, jsonb) to authenticated, service_role;
