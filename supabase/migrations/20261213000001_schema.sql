-- ============================================================================
-- Migration 01: Core Schema, Constraints, Indexes, and Student Code Generator
-- All timestamps use timestamptz (stored in UTC; displayed in Asia/Colombo).
-- Row Level Security is enabled on every table immediately upon creation.
-- ============================================================================

-- 1. PROFILES
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'student')),
  full_name text not null check (btrim(full_name) <> ''),
  student_code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint profiles_student_code_by_role check (
    (role = 'admin' and student_code is null)
    or (role = 'student' and student_code is not null and btrim(student_code) <> '')
  )
);

alter table public.profiles enable row level security;

create index profiles_role_active_idx on public.profiles (role, is_active);

-- 2. CLASSES
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  academic_year integer not null check (academic_year between 2000 and 2100),
  created_at timestamptz not null default now()
);

alter table public.classes enable row level security;

create index classes_academic_year_idx on public.classes (academic_year desc, name);

-- 3. ENROLLMENTS
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint enrollments_class_student_unique unique (class_id, student_id)
);

alter table public.enrollments enable row level security;

-- Index student_id first for fast student RLS membership lookups
create index enrollments_student_class_idx on public.enrollments (student_id, class_id);

-- 4. NOTES
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  file_path text not null check (btrim(file_path) <> ''),
  file_size bigint not null check (file_size >= 0),
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;

create index notes_class_created_idx on public.notes (class_id, created_at desc);

-- 5. EXAMS
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  duration_minutes integer not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  constraint exams_closes_after_opens check (closes_at > opens_at),
  constraint exams_duration_positive check (duration_minutes > 0)
);

alter table public.exams enable row level security;

create index exams_class_opens_idx on public.exams (class_id, opens_at desc);

-- 6. QUESTIONS (plain-text A-D options; NO correct answer column)
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  position integer not null check (position > 0),
  question_text text not null check (btrim(question_text) <> ''),
  option_a text not null check (btrim(option_a) <> ''),
  option_b text not null check (btrim(option_b) <> ''),
  option_c text not null check (btrim(option_c) <> ''),
  option_d text not null check (btrim(option_d) <> ''),
  constraint questions_exam_position_unique unique (exam_id, position) deferrable initially immediate
);

alter table public.questions enable row level security;

-- 7. QUESTION KEYS (isolated answer key table; students NEVER have select access)
create table public.question_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  correct_option text not null check (correct_option in ('A', 'B', 'C', 'D'))
);

alter table public.question_keys enable row level security;

-- 8. ATTEMPTS (raw correct_count & total_questions only; never store rounded %)
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  correct_count integer check (correct_count is null or correct_count >= 0),
  total_questions integer check (total_questions is null or total_questions >= 0),
  shuffle_seed integer not null,
  constraint attempts_exam_student_unique unique (exam_id, student_id),
  constraint attempts_score_consistency check (
    (submitted_at is null and correct_count is null and total_questions is null)
    or (
      submitted_at is not null
      and correct_count is not null
      and total_questions is not null
      and correct_count <= total_questions
    )
  )
);

alter table public.attempts enable row level security;

create index attempts_student_idx on public.attempts (student_id, started_at desc);
create index attempts_unsubmitted_deadline_idx
  on public.attempts (exam_id, deadline_at)
  where submitted_at is null;

-- 9. ATTEMPT ANSWERS
create table public.attempt_answers (
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_option text not null check (selected_option in ('A', 'B', 'C', 'D')),
  saved_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

alter table public.attempt_answers enable row level security;

create index attempt_answers_question_idx on public.attempt_answers (question_id);

-- 10. PAPER MARKS
create table public.paper_marks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  exam_date date not null,
  marks numeric(5,2) not null check (marks >= 0 and marks <= 100),
  created_at timestamptz not null default now()
);

alter table public.paper_marks enable row level security;

create index paper_marks_student_date_idx on public.paper_marks (student_id, exam_date desc);
create index paper_marks_class_date_idx on public.paper_marks (class_id, exam_date desc);

-- 11. STUDENT CODE COUNTERS (concurrency-safe sequence state per academic year)
create table public.student_code_counters (
  year_short smallint primary key check (year_short between 0 and 99),
  last_seq integer not null default 0 check (last_seq >= 0)
);

alter table public.student_code_counters enable row level security;

-- ============================================================================
-- PRIVILEGE HARDENING
-- Anonymous unauthenticated visitors never query tables directly.
-- ============================================================================
revoke all on table
  public.profiles,
  public.classes,
  public.enrollments,
  public.notes,
  public.exams,
  public.questions,
  public.question_keys,
  public.attempts,
  public.attempt_answers,
  public.paper_marks,
  public.student_code_counters
from public, anon;

grant select, insert, update, delete on table
  public.profiles,
  public.classes,
  public.enrollments,
  public.notes,
  public.exams,
  public.questions,
  public.question_keys,
  public.attempts,
  public.paper_marks,
  public.student_code_counters
to authenticated;

-- attempt_answers is never written directly by clients (only via save_answer RPC)
grant select on table public.attempt_answers to authenticated;

grant all on table
  public.profiles,
  public.classes,
  public.enrollments,
  public.notes,
  public.exams,
  public.questions,
  public.question_keys,
  public.attempts,
  public.attempt_answers,
  public.paper_marks,
  public.student_code_counters
to service_role;

-- ============================================================================
-- CONCURRENCY-SAFE STUDENT CODE GENERATOR
-- Usage: select public.next_student_code(2026); -> 'S26-001', 'S26-002', ...
-- Also accepts two-digit year (e.g. 26 -> 'S26-001').
-- ============================================================================
create or replace function public.next_student_code(year integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yy smallint;
  v_prefix text;
  v_existing_max integer;
  v_next integer;
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_caller uuid := auth.uid();
begin
  -- Allow service_role, SQL Editor superuser/admin roles, or an active admin profile
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or (
      v_caller is not null
      and exists (
        select 1
        from public.profiles p
        where p.id = v_caller
          and p.role = 'admin'
          and p.is_active = true
      )
    )
  ) then
    raise exception 'Only an administrator can generate student codes.';
  end if;

  if year is null or not (year between 0 and 99 or year between 2000 and 2099) then
    raise exception 'Invalid year %. Pass a 4-digit year (2000-2099) or 2-digit year (0-99).', year;
  end if;

  v_yy := (year % 100)::smallint;
  v_prefix := 'S' || lpad(v_yy::text, 2, '0') || '-';

  -- Transaction-scoped advisory lock serializes concurrent requests for the same year
  perform pg_advisory_xact_lock(hashtext('public.next_student_code'), v_yy::integer);

  -- Account for any codes that may already exist in public.profiles
  select coalesce(max(substring(p.student_code from 5)::integer), 0)
    into v_existing_max
  from public.profiles p
  where p.student_code like v_prefix || '%'
    and substring(p.student_code from 5) ~ '^[0-9]+$';

  insert into public.student_code_counters (year_short, last_seq)
  values (v_yy, v_existing_max + 1)
  on conflict (year_short) do update
    set last_seq = greatest(public.student_code_counters.last_seq, v_existing_max) + 1
  returning last_seq into v_next;

  return v_prefix || case
    when v_next < 1000 then lpad(v_next::text, 3, '0')
    else v_next::text
  end;
end;
$$;

revoke execute on function public.next_student_code(integer) from public, anon;
grant execute on function public.next_student_code(integer) to authenticated, service_role;
