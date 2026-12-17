# Tutorial College Learning Platform

Online learning platform for a single tutorial college in Sri Lanka, built with Next.js (App Router, TypeScript), Tailwind CSS, and Supabase (Postgres, Auth, Storage, Row Level Security).

## Local Development

1. Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose in any `NEXT_PUBLIC_` variable)
2. Start the development server:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000` (redirects unauthenticated visitors to `/login`).

---

## Database Migrations (`supabase/migrations/`)

### Recommended: Supabase CLI

`supabase/config.toml` is included in the repository. To link your project and push all migrations:

```bash
npx supabase init          # only if initializing a fresh clone without supabase/config.toml
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

To check which migrations are applied locally vs. remotely:

```bash
npx supabase migration list
```

### Fallback: Supabase Dashboard SQL Editor

Alternatively, run the SQL files in order inside the **Supabase Dashboard -> SQL Editor** (paste each file and click **Run**):

1. `supabase/migrations/20261213000001_schema.sql` — Creates all tables (`profiles`, `classes`, `enrollments`, `notes`, `exams`, `questions`, `question_keys`, `attempts`, `attempt_answers`, `paper_marks`, and `student_code_counters`), enables RLS on every table, adds foreign-key and lookup indexes, revokes `anon` table access, and defines `next_student_code(year)`.
2. `supabase/migrations/20261213000002_rls_policies.sql` — Creates `is_admin()`, `is_active_student()`, a profile role-escalation guard trigger, and all Row Level Security policies.
3. `supabase/migrations/20261213000003_exam_rpcs.sql` — Creates `calc_percentage(correct_count, total_questions)`, the `attempt_results` view (`security_invoker = true`), and the seven exam RPC functions (`start_attempt`, `get_attempt_questions`, `save_answer`, `submit_attempt`, `finalize_expired_attempts`, `get_attempt_review`, `reopen_attempt`).
4. `supabase/migrations/20261213000004_notes_storage.sql` — Creates the private `notes` Supabase Storage bucket (`public = false`, `file_size_limit = 10485760` / 10 MB, `allowed_mime_types = ['application/pdf']`) and configures `storage.objects` RLS policies.
5. `supabase/migrations/20261213000005_admin_exam_questions_rpc.sql` — Creates transactional admin RPCs (`admin_save_exam_question`, `admin_delete_exam_question`, `admin_import_exam_questions`) so `questions` and `question_keys` are always written or replaced atomically in a single Postgres transaction while enforcing draft/no-attempt locks.
6. `supabase/migrations/20261213000006_student_exam_question_counts_rpc.sql` — Creates `get_published_exam_question_counts(uuid[])` (`SECURITY DEFINER`) so enrolled students can read question counts for published exams without direct `SELECT` on `public.questions` or using the service-role key.
7. `supabase/migrations/20261213000007_perf_indexes.sql` — Adds partial and composite indexes for published exams, recent submissions, paper marks ordering, and latest notes.
8. `supabase/migrations/20261217000008_exam_lockdown_violations.sql` — Adds `violation_count` on `public.attempts` and the `record_attempt_violation` RPC.
9. `supabase/migrations/20261217000009_schema_version.sql` — Adds `public.schema_meta` (`schema_version = '9'`) and `public.get_schema_version()` for `/api/health` schema verification.

For end-to-end verification, see [docs/TESTING.md](docs/TESTING.md) and the transactional RLS/RPC proof script at `supabase/tests/rls_and_rpc_security_tests.sql`.

For production setup on Vercel + Supabase, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Private Notes Storage Bucket (`notes`)

Running `20261213000004_notes_storage.sql` in the **Supabase SQL Editor** sets up the `notes` bucket automatically (no manual Dashboard toggle required):

- **Bucket name**: `notes` (`public = false`, no public URLs).
- **Object layout**: uploaded PDFs are stored under `{class_id}/{uuid}.pdf` inside bucket `notes` (recorded in `public.notes.file_path` as `notes/{class_id}/{uuid}.pdf`).
- **Limits**: `application/pdf` only (verified via `%PDF-` header bytes on the server), maximum `10 MB`.
- **Signed URLs**: generated on the server only when a user taps a note, expiring in **5 minutes** (`300` seconds). Storage paths are never sent to the browser.
- **Storage RLS policies on `storage.objects`**:
  - `notes_bucket_select_enrolled_or_admin`: Admin reads all files in `notes`; an active student reads only files linked to a `public.notes` row whose `class_id` they are enrolled in.
  - `notes_bucket_admin_insert` / `notes_bucket_admin_update` / `notes_bucket_admin_delete`: Only admin can upload, update, or delete files in `notes`.

---

## Creating the Owner (`admin`) Account

There is no self sign-up. Create the single owner/teacher account using **either** the Supabase Dashboard + SQL Editor or the included one-time script.

### Option A: Supabase Dashboard + SQL Editor

1. In **Supabase Dashboard -> Authentication -> Providers -> Email**, disable public sign-ups if desired (**Allow new users to sign up** = off).
2. Go to **Authentication -> Users -> Add user -> Create new user**.
3. Enter the owner's real email address and password, keep **Auto Confirm User** checked, and click **Create user**.
4. Open **SQL Editor** and insert the matching `public.profiles` row (replace the email and full name):
   ```sql
   insert into public.profiles (id, role, full_name, student_code, is_active)
   select
     u.id,
     'admin',
     'Teacher Name',
     null,
     true
   from auth.users u
   where lower(u.email) = lower('owner@example.com')
   on conflict (id) do update
     set role = 'admin',
         full_name = excluded.full_name,
         student_code = null,
         is_active = true;
   ```
5. Sign in at `/login` by typing the owner's email address into the **Student ID** field along with the password.

### Option B: One-Time CLI Script

With `.env.local` configured (and migrations applied), run:

```bash
node scripts/create-owner.mjs owner@example.com "YourStrongPassword123" "Teacher Name"
```

This creates (or locates) the confirmed Supabase Auth user and upserts the `profiles` row with `role = 'admin'`.

---

## Student Authentication Model

- Students log in at `/login` with their **Student ID** (for example `S26-001`) and password.
- Because Supabase Auth requires an email address, the server derives a synthetic email `<lowercase-student-code>@students.invalid` (for example `s26-001@students.invalid`). Students never see or enter this synthetic email.
- Inputs containing `@` are treated as the owner's real email address.
- Inactive accounts (`is_active = false`) are immediately signed out on login and on protected route requests.

### Login Rate Limiting & Lockout

- **What Supabase provides**: Built-in IP-based rate limits on Auth endpoints (configurable in **Supabase Dashboard -> Authentication -> Rate Limits**).
- **Important Server Action caveat**: Because `signInAction` runs on the Next.js server, Supabase Auth sees the **server's IP** (not each student's browser IP). A school computer lab or serverless deployment shares that IP, so Supabase's IP limit alone cannot isolate individual brute-force attempts.
- **What the app adds (`src/lib/auth/rate-limit.ts`)**: Per-identifier sliding-window throttling (5 failed attempts within 15 minutes temporarily locks that Student ID / email for 15 minutes, cleared on successful login).
- **What is still missing for multi-instance production**: The current limiter uses in-memory per-instance state. On multi-instance serverless hosting (e.g. Vercel with multiple warm lambdas), replace the `Map` in `src/lib/auth/rate-limit.ts` with a shared store such as Upstash Redis or a Postgres `login_attempts` table, and optionally add CAPTCHA (Turnstile) if public abuse becomes a concern.

### How to Create Students

1. Sign in as the owner (`admin`) and open **Classes** (`/admin/classes`) to create at least one class (e.g., `Grade 10 Science`, academic year `2026`).
2. Open **Students** (`/admin/students`).
3. Fill in the student's **Full name**, enter or click **Generate** for an initial password (minimum 6 characters), and check the class(es) to enroll them in.
4. Click **Create student account**. The server automatically assigns the next code (`S26-001`, `S26-002`, ...) via `next_student_code`, creates the Auth user, and inserts the profile and enrollments atomically.
5. Use **Copy login details** or **Print slip** on the one-time **Login details** card to hand the Student ID and password to the student.
6. To reset a forgotten password or deactivate/reactivate a student later, open the student's detail page from **Students**.

---

## Deterministic Exam Option Shuffling & Canonical Mapping

When a student starts an exam, Postgres (`start_attempt`) assigns a random `shuffle_seed` on `public.attempts` and orders questions deterministically by `md5(shuffle_seed || ':' || question_id)`.

Option order is shuffled per attempt and per question using the same `shuffle_seed` in `src/lib/exams/option-shuffle.ts`:

1. **Per-question seed**: Computes a 32-bit FNV-1a hash of `"${shuffleSeed}:${questionId}"` and seeds a pure Mulberry32 PRNG, so each question gets its own independent permutation that stays identical across page reloads and devices.
2. **Fisher-Yates permutation with canonical key tracking**: Shuffles `[{ originalKey: 'A', text: option_a }, { originalKey: 'B', text: option_b }, { originalKey: 'C', text: option_c }, { originalKey: 'D', text: option_d }]`, then assigns top-to-bottom UI badges `displayLetter` (`'A'`, `'B'`, `'C'`, `'D'`).
3. **Canonical storage**: Tapping a displayed option button always sends `option.originalKey` (never `option.displayLetter`) to `save_answer`. Selected state compares `savedSelectedOption === option.originalKey`, and `submit_attempt` compares `attempt_answers.selected_option` directly against `question_keys.correct_option`.
4. **Consistent post-close review**: `/exams/[attemptId]/result` runs `buildShuffledOptions(shuffleSeed, questionId, ...)` after `now() > closes_at`, so the review screen displays options and letters in the exact order the student saw during their attempt.

---

## Row Level Security (RLS) Policy Summary

Every table in `public` has RLS enabled and `anon` access revoked. Policies apply to `authenticated` users:

| Table | Policy | What It Allows |
| --- | --- | --- |
| `profiles` | `profiles_select_own_or_admin` | A logged-in user reads their own profile row; admin reads all profiles. |
| `profiles` | `profiles_admin_insert` / `update` / `delete` | Only admin can insert, update, or delete profile rows. A `BEFORE UPDATE` trigger also blocks non-admins from changing `role`, `student_code`, or `is_active`. |
| `classes` | `classes_select_enrolled_or_admin` | Admin reads all classes; an active student reads only classes where they have an `enrollments` row. |
| `classes` | `classes_admin_insert` / `update` / `delete` | Only admin can create, update, or delete classes. |
| `enrollments` | `enrollments_select_own_or_admin` | Admin reads all enrollments; an active student reads only their own enrollment rows. |
| `enrollments` | `enrollments_admin_insert` / `update` / `delete` | Only admin can enroll or unenroll students. |
| `notes` | `notes_select_enrolled_or_admin` | Admin reads all notes; an active student reads notes belonging to classes they are enrolled in. |
| `notes` | `notes_admin_insert` / `update` / `delete` | Only admin can create, update, or delete note records. |
| `exams` | `exams_select_published_enrolled_or_admin` | Admin reads all exams (including drafts); an active student reads only published exams (`is_published = true`) for classes they are enrolled in. |
| `exams` | `exams_admin_insert` / `update` / `delete` | Only admin can create, edit, publish, or delete exams. |
| `questions` | `questions_admin_all` | Admin has full read/write access. Students have **no direct `SELECT` or write** access (questions are served only via `get_attempt_questions` and `get_attempt_review` RPCs). |
| `question_keys` | `question_keys_admin_all` | Admin only. Students **never** have direct access to answer keys; correct options are revealed only by `get_attempt_review` after `now() > closes_at`. |
| `attempts` | `attempts_select_own_or_admin` | Admin reads all attempts; an active student reads only their own attempts. |
| `attempts` | `attempts_admin_insert` / `update` / `delete` | Only admin can directly modify attempts. Students start and submit attempts exclusively via `start_attempt`, `submit_attempt`, and `finalize_expired_attempts` RPCs. |
| `attempt_answers` | `attempt_answers_select_own_or_admin` | Admin reads all saved answers; an active student reads only answers belonging to their own attempts. Direct client writes are disabled (answers are saved only via `save_answer` RPC). |
| `paper_marks` | `paper_marks_select_own_or_admin` | Admin reads all paper-exam marks; an active student reads only their own paper marks. |
| `paper_marks` | `paper_marks_admin_insert` / `update` / `delete` | Only admin can record, edit, or delete paper-exam marks. |
| `student_code_counters` | `student_code_counters_admin_all` | Admin only (used internally by `next_student_code(year)`). |
