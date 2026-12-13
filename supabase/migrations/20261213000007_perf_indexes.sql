-- ============================================================================
-- Migration 07: Query Performance Indexes
-- Adds partial and composite indexes matching hot read paths on the student
-- home/exams/notes pages and the admin dashboard/marks screens.
-- ============================================================================

create index if not exists exams_published_opens_idx
  on public.exams (class_id, opens_at desc)
  where is_published = true;

create index if not exists exams_published_closes_idx
  on public.exams (closes_at)
  where is_published = true;

create index if not exists attempts_submitted_at_desc_idx
  on public.attempts (submitted_at desc)
  where submitted_at is not null;

create index if not exists paper_marks_exam_date_created_idx
  on public.paper_marks (exam_date desc, created_at desc);

create index if not exists notes_created_at_desc_idx
  on public.notes (created_at desc);
