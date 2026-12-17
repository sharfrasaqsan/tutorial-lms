-- ============================================================================
-- Migration 12: Normalize notes.file_path, Orphan Storage Cleanup, and
-- Class Archiving (classes.is_archived)
-- ============================================================================

-- 1. Normalize notes.file_path to store "<class_id>/<uuid>.pdf" without "notes/"
update public.notes
   set file_path = substring(file_path from 7)
 where file_path like 'notes/%';

-- Simplify storage SELECT policy to compare n.file_path = objects.name only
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

-- 2. Orphaned Storage object cleanup (deletes unlinked PDFs older than 1 day)
create or replace function public.cleanup_orphan_note_objects()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_deleted integer := 0;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  with deleted as (
    delete from storage.objects o
     where o.bucket_id = 'notes'
       and o.created_at < now() - interval '1 day'
       and not exists (
         select 1
         from public.notes n
         where n.file_path = o.name
       )
    returning o.id
  )
  select count(*)::integer into v_deleted from deleted;

  return coalesce(v_deleted, 0);
end;
$$;

revoke execute on function public.cleanup_orphan_note_objects() from public, anon, authenticated;
grant execute on function public.cleanup_orphan_note_objects() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (
      select 1 from cron.job where jobname = 'cleanup-orphan-note-objects'
    ) then
      perform cron.schedule(
        'cleanup-orphan-note-objects',
        '0 4 * * *',
        'select public.cleanup_orphan_note_objects();'
      );
    end if;
  end if;
end
$$;

-- 3. Class archiving support (students keep read access to existing notes/marks)
alter table public.classes
  add column if not exists is_archived boolean not null default false;

create index if not exists idx_classes_archived_year_name
  on public.classes (is_archived, academic_year desc, name asc);
