-- ============================================================================
-- Migration 04: Private "notes" Storage Bucket and Storage RLS Policies
-- No public access. PDF only (max 10 MB).
-- Admin: upload, read, update, delete.
-- Active Student: read only files linked to a public.notes row in an enrolled class.
-- ============================================================================

-- Unique index on public.notes(file_path) for fast Storage RLS lookups
create unique index if not exists notes_file_path_unique_idx
  on public.notes (file_path);

-- Create (or enforce settings on) the private "notes" Storage bucket
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'notes',
  'notes',
  false,
  10485760, -- 10 MB (10 * 1024 * 1024 bytes)
  array['application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['application/pdf'];

-- Drop policies first if re-running in SQL Editor so the script is idempotent
drop policy if exists notes_bucket_select_enrolled_or_admin on storage.objects;
drop policy if exists notes_bucket_admin_insert on storage.objects;
drop policy if exists notes_bucket_admin_update on storage.objects;
drop policy if exists notes_bucket_admin_delete on storage.objects;

-- SELECT: Admin reads all files in "notes"; active students read only files
-- whose corresponding public.notes row belongs to a class they are enrolled in.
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
          where (
            n.file_path = objects.name
            or n.file_path = 'notes/' || objects.name
          )
            and e.student_id = (select auth.uid())
        )
      )
    )
  );

-- INSERT: Admin only
create policy notes_bucket_admin_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'notes'
    and (select public.is_admin())
  );

-- UPDATE: Admin only
create policy notes_bucket_admin_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'notes'
    and (select public.is_admin())
  )
  with check (
    bucket_id = 'notes'
    and (select public.is_admin())
  );

-- DELETE: Admin only
create policy notes_bucket_admin_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'notes'
    and (select public.is_admin())
  );
