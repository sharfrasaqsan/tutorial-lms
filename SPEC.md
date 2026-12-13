# Specification — Tutorial College LMS

## 1. Goal
Provide a focused, mobile-first online learning platform for a single tutorial college in Sri Lanka where the owner/teacher manages classes, students, PDF notes, scheduled MCQ exams, and marks, and enrolled students access their materials, take timed exams, and track their scores.

## 2. Users & Roles
- **Owner / Teacher (`role = "admin"`)**: Single administrator account created via SQL/script. Signs in with email + password. Full access to manage classes, students, notes, exams, questions, attempts, and paper marks.
- **Student (`role = "student"`)**: Created by the owner (no self sign-up). Signs in with a generated Student ID (e.g. `S26-001`) and password. Reads only enrolled classes, notes, published exams, own attempts, and own marks. Inactive students (`is_active = false`) are blocked from signing in.

## 3. Core Scope & Features
- **Classes & Enrollments**: Create/rename/delete classes by academic year; enroll/remove active students. Deleting a class with existing exams is blocked.
- **Student Accounts**: Auto-generated concurrency-safe `S{YY}-{NNN}` codes, synthetic email mapping (`s26-001@students.invalid`), one-time printable/copyable login slip on creation or password reset, and account deactivation/reactivation.
- **Notes (PDF)**: Private Supabase Storage bucket (`notes`, max 10 MB, PDF only). Students open notes via on-demand 5-minute signed URLs; storage paths are never exposed.
- **Scheduled Online MCQ Exams**: Plain-text single-answer (A–D) questions, `Asia/Colombo` scheduling stored as UTC `timestamptz`, one attempt per student, deterministic question and option shuffling (`shuffle_seed`), server-clock offset countdown, optimistic autosave with exponential-backoff retry, lazy expiration finalization, and post-close answer review (`now() > closes_at`).
- **Bulk Question Upload**: Browser-side `.xlsx`/`.csv` validation with row-numbered errors, preview table, and atomic replace/append import.
- **Marks Tracking**: Raw `correct_count` and `total_questions` stored (1-decimal percentage computed on read), CSV export, admin attempt reopening, fast keyboard-friendly paper-exam marks entry (0–100), and student SVG progress chart.

## 4. Non-Goals
- Multi-tenancy (multiple colleges)
- Self sign-up or public marketing pages
- Essay/written answers, image/LaTeX questions, or negative marking
- Fee/payment collection or attendance tracking

## 5. Data Model & Security
- **Tables (all RLS-enabled)**: `profiles`, `classes`, `enrollments`, `notes`, `exams`, `questions`, `question_keys`, `attempts`, `attempt_answers`, `paper_marks`, `student_code_counters`.
- **Answer Key Isolation**: `question_keys` is admin-only; `questions` has no direct student `SELECT` policy and is served only via `SECURITY DEFINER` RPCs (`get_attempt_questions` while active, `get_attempt_review` after `closes_at`).
- **Server-Only Secrets**: `SUPABASE_SERVICE_ROLE_KEY` is guarded by `import "server-only"` and never exposed in `NEXT_PUBLIC_` variables.
