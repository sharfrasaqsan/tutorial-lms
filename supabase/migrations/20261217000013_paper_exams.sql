-- ============================================================================
-- Migration 13: Parent paper_exams Table, Present/Absent Status, Max Marks,
-- and Transactional Admin Paper Exam RPCs
--
-- Note: Legacy columns paper_marks.class_id, paper_marks.title, and
-- paper_marks.exam_date are retained temporarily for safe rollout and will be
-- dropped in a follow-up migration once all environments are on v13+.
-- ============================================================================

-- 1. Create parent paper_exams table
create table if not exists public.paper_exams (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  exam_date date not null,
  max_marks numeric(6,2) not null default 100 check (max_marks > 0),
  created_at timestamptz not null default now(),
  unique (class_id, title, exam_date)
);

create index if not exists idx_paper_exams_class_date
  on public.paper_exams (class_id, exam_date desc);

alter table public.paper_exams enable row level security;

revoke all on table public.paper_exams from public, anon;
grant select, insert, update, delete on table public.paper_exams to authenticated;
grant all on table public.paper_exams to service_role;

drop policy if exists paper_exams_select_enrolled_or_admin on public.paper_exams;
create policy paper_exams_select_enrolled_or_admin
  on public.paper_exams
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.is_active_student())
      and exists (
        select 1
        from public.enrollments e
        where e.class_id = paper_exams.class_id
          and e.student_id = (select auth.uid())
      )
    )
  );

drop policy if exists paper_exams_admin_insert on public.paper_exams;
create policy paper_exams_admin_insert
  on public.paper_exams
  for insert
  to authenticated
  with check ((select public.is_admin()));

drop policy if exists paper_exams_admin_update on public.paper_exams;
create policy paper_exams_admin_update
  on public.paper_exams
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists paper_exams_admin_delete on public.paper_exams;
create policy paper_exams_admin_delete
  on public.paper_exams
  for delete
  to authenticated
  using ((select public.is_admin()));

-- 2. Alter paper_marks: add paper_exam_id, status ('present'|'absent'), nullable marks
alter table public.paper_marks
  add column if not exists paper_exam_id uuid references public.paper_exams(id) on delete cascade;

alter table public.paper_marks
  add column if not exists status text not null default 'present';

-- Drop legacy fixed 0..100 check constraint if present
alter table public.paper_marks
  drop constraint if exists paper_marks_marks_check;

alter table public.paper_marks
  alter column marks drop not null,
  alter column marks type numeric(6,2);

alter table public.paper_marks
  drop constraint if exists paper_marks_status_check;
alter table public.paper_marks
  add constraint paper_marks_status_check
  check (status in ('present', 'absent'));

alter table public.paper_marks
  drop constraint if exists paper_marks_status_marks_check;
alter table public.paper_marks
  add constraint paper_marks_status_marks_check
  check (
    (status = 'absent' and marks is null)
    or (status = 'present' and marks is not null and marks >= 0)
  );

-- 3. Backfill paper_exams from existing paper_marks rows
insert into public.paper_exams (class_id, title, exam_date, max_marks)
select distinct pm.class_id, pm.title, pm.exam_date, 100
from public.paper_marks pm
where pm.paper_exam_id is null
on conflict (class_id, title, exam_date) do nothing;

update public.paper_marks pm
   set paper_exam_id = pe.id
  from public.paper_exams pe
 where pm.paper_exam_id is null
   and pm.class_id = pe.class_id
   and pm.title = pe.title
   and pm.exam_date = pe.exam_date;

alter table public.paper_marks
  alter column paper_exam_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'paper_marks_paper_exam_student_unique'
  ) then
    alter table public.paper_marks
      add constraint paper_marks_paper_exam_student_unique
      unique (paper_exam_id, student_id);
  end if;
end
$$;

-- 4. Triggers enforcing marks <= paper_exams.max_marks
create or replace function public.validate_paper_mark_against_max()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_max numeric(6,2);
begin
  if new.status = 'absent' then
    return new;
  end if;

  select pe.max_marks
    into v_max
  from public.paper_exams pe
  where pe.id = new.paper_exam_id;

  if v_max is null then
    raise exception 'Parent paper exam not found.';
  end if;

  if new.marks > v_max then
    raise exception 'Marks (%) cannot exceed max_marks (%).', new.marks, v_max
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_paper_marks_max_check on public.paper_marks;
create trigger trg_paper_marks_max_check
  before insert or update on public.paper_marks
  for each row
  execute function public.validate_paper_mark_against_max();

create or replace function public.validate_paper_exam_max_marks_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.paper_marks pm
    where pm.paper_exam_id = new.id
      and pm.status = 'present'
      and pm.marks > new.max_marks
  ) then
    raise exception 'Cannot lower max_marks below an existing student mark.'
      using errcode = 'P0001', detail = 'INVALID_OPTION';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_paper_exams_max_marks_update on public.paper_exams;
create trigger trg_paper_exams_max_marks_update
  before update of max_marks on public.paper_exams
  for each row
  execute function public.validate_paper_exam_max_marks_update();

-- 5. Transactional admin RPCs (SECURITY INVOKER, admin-only)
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
  v_title text := btrim(coalesce(p_title, ''));
  v_entry jsonb;
  v_student_id uuid;
  v_status text;
  v_marks numeric(6,2);
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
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
      paper_exam_id,
      student_id,
      class_id,
      title,
      exam_date,
      status,
      marks
    )
    values (
      v_exam_id,
      v_student_id,
      p_class_id,
      v_title,
      p_exam_date,
      v_status,
      v_marks
    )
    on conflict (paper_exam_id, student_id) do update
      set class_id = excluded.class_id,
          title = excluded.title,
          exam_date = excluded.exam_date,
          status = excluded.status,
          marks = excluded.marks;
  end loop;

  return v_exam_id;
end;
$$;

revoke execute on function public.admin_save_paper_exam(uuid, uuid, text, date, numeric, jsonb) from public, anon;
grant execute on function public.admin_save_paper_exam(uuid, uuid, text, date, numeric, jsonb) to authenticated, service_role;

create or replace function public.admin_delete_paper_exam(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  delete from public.paper_exams
   where id = p_id;
end;
$$;

revoke execute on function public.admin_delete_paper_exam(uuid) from public, anon;
grant execute on function public.admin_delete_paper_exam(uuid) to authenticated, service_role;
