# System Map (`/audit/MAP.md`)

**App**: Tutorial College LMS (`tutorial-lms`) — single-college learning platform in Sri Lanka (`Asia/Colombo` display, UTC `timestamptz` storage).  
**Stack**: Next.js 16.5.1 (App Router, TypeScript strict + `noUncheckedIndexedAccess`), Tailwind CSS v4, `@supabase/supabase-js` 2.120.0, `@supabase/ssr` 0.12.7, `xlsx` 0.18.5 (lazy-loaded), `papaparse` 5.5.3 (lazy-loaded), Vercel + Supabase.

## Routes
- **Public / Auth**: `/`, `/login`, `/api/health`, `/robots.txt`, `/icon.svg`
- **Student (`(student)` shell)**: `/home`, `/notes`, `/exams`, `/exams/start/[examId]`, `/marks`, `/exams/[attemptId]/result`
- **Live Exam (`(exam)` distraction-free shell)**: `/exams/[attemptId]`
- **Admin (`(admin)` shell)**: `/admin`, `/admin/students`, `/admin/students/[studentId]`, `/admin/classes`, `/admin/classes/[classId]`, `/admin/notes`, `/admin/exams`, `/admin/exams/[examId]`, `/admin/marks`

## Middleware / Proxy
- `src/proxy.ts` + `src/lib/supabase/proxy.ts` — Refreshes Supabase Auth session cookies, redirects unauthenticated requests (except `/login`, `/api/health`, `/robots.txt`, static assets) to `/login?next=...`, signs out `is_active = false` profiles, and enforces `admin` vs `student` route boundaries.

## Database (`supabase/migrations/`)
1. `20261213000001_schema.sql`: `profiles`, `classes`, `enrollments`, `notes`, `exams`, `questions`, `question_keys`, `attempts`, `attempt_answers`, `paper_marks`, `student_code_counters`; RLS enabled on all; `anon` revoked; `next_student_code(integer)`.
2. `20261213000002_rls_policies.sql`: `is_admin()`, `is_active_student()`, `guard_profile_privileged_columns()` trigger, all table RLS policies.
3. `20261213000003_exam_rpcs.sql`: `calc_percentage()`, `attempt_results` view (`security_invoker = true`), `start_attempt`, `get_attempt_questions`, `save_answer`, `submit_attempt`, `finalize_expired_attempts`, `get_attempt_review`, `reopen_attempt`.
4. `20261213000004_notes_storage.sql`: Private `notes` Storage bucket (10 MB, `application/pdf` only) + `storage.objects` RLS policies.
5. `20261213000005_admin_exam_questions_rpc.sql`: `admin_save_exam_question`, `admin_delete_exam_question`, `admin_import_exam_questions`.
6. `20261213000006_student_exam_question_counts_rpc.sql`: `get_published_exam_question_counts(uuid[])`.

## Server Actions & Queries
- Auth: `src/lib/auth/actions.ts`, `src/lib/auth/session.ts`, `src/lib/auth/identifier.ts`, `src/lib/auth/rate-limit.ts`
- Admin: `src/lib/admin/classes-actions.ts`, `src/lib/admin/students-actions.ts`, `src/lib/admin/exams-actions.ts`, `src/lib/admin/exams-queries.ts`, `src/lib/admin/marks-actions.ts`, `src/lib/admin/marks-queries.ts`
- Notes: `src/lib/notes/actions.ts`
- Student: `src/lib/student/exams-actions.ts`, `src/lib/student/exams-queries.ts`, `src/lib/student/dashboard-queries.ts`

## Environment Variables
- `NEXT_PUBLIC_SUPABASE_URL` (public)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only via `import "server-only"` in `src/lib/supabase/admin.ts`)
