# Production Deployment Guide

Follow these steps to deploy the Tutorial College Learning Platform to **Vercel** with a dedicated **Supabase Production** project.

---

## 1. Create a Separate Supabase Production Project

**Do not reuse your development Supabase project.** Create a brand-new project in the Supabase Dashboard (prefer a region close to Sri Lanka, such as **Singapore `ap-southeast-1`** or **Mumbai `ap-south-1`**).

### 1.1 Run Database & Storage Migrations

#### Recommended: Supabase CLI

`supabase/config.toml` is already included in the repository. From the project root:

```bash
npx supabase init          # only needed if setting up a fresh clone without supabase/config.toml
npx supabase link --project-ref <prod-project-ref>
npx supabase db push
```

Check which migrations have been applied on the linked project:

```bash
npx supabase migration list
```

#### Fallback: Supabase Dashboard SQL Editor

If you cannot use the Supabase CLI, open **Supabase Dashboard -> SQL Editor** in your **production** project and run each file in `supabase/migrations/` in exact order:

1. `supabase/migrations/20261213000001_schema.sql` — Tables, constraints, indexes, `next_student_code(year)`.
2. `supabase/migrations/20261213000002_rls_policies.sql` — `is_admin()`, `is_active_student()`, profile guard trigger, RLS policies.
3. `supabase/migrations/20261213000003_exam_rpcs.sql` — `calc_percentage`, `attempt_results`, and exam attempt RPCs.
4. `supabase/migrations/20261213000004_notes_storage.sql` — Creates the **private `notes` Storage bucket** (`public = false`, `10 MB` limit, `application/pdf` only) and `storage.objects` RLS policies.
5. `supabase/migrations/20261213000005_admin_exam_questions_rpc.sql` — Transactional admin question management RPCs.
6. `supabase/migrations/20261213000006_student_exam_question_counts_rpc.sql` — Student-safe published exam question count RPC.
7. `supabase/migrations/20261213000007_perf_indexes.sql` — Performance indexes for published exams, recent submissions, paper marks, and latest notes.
8. `supabase/migrations/20261217000008_exam_lockdown_violations.sql` — Adds `violation_count` on `attempts` and the `record_attempt_violation` RPC.
9. `supabase/migrations/20261217000009_schema_version.sql` — Adds `schema_meta` (`schema_version = '9'`) and `get_schema_version()` for `/api/health`.
10. `supabase/migrations/20261217000010_harden_exam_rpcs.sql` — Adds structured RPC error codes, 10s `attempt_grace()`, `server_now()`, `attempt_violations` history table, and `finalize_all_expired()` (with optional `pg_cron` schedule).
11. `supabase/migrations/20261217000011_auth_hardening_and_passwords.sql` — Adds `custom_access_token_hook`, `login_attempts` rate-limiting table/RPCs, `profiles.must_change_password`, `clear_must_change_password()`, and `revoke_user_sessions()`.
12. `supabase/migrations/20261217000012_notes_direct_upload_and_class_archive.sql` — Normalizes `notes.file_path`, adds `cleanup_orphan_note_objects()` (with optional daily `pg_cron` schedule), and adds `classes.is_archived`.
13. `supabase/migrations/20261217000013_paper_exams.sql` — Adds parent `paper_exams` table (`max_marks`), `paper_marks.status` (`present`/`absent`), backfill from legacy rows, and transactional `admin_save_paper_exam` / `admin_delete_paper_exam` RPCs.
14. `supabase/migrations/20261217000014_key_corrections_and_exam_lifecycle.sql` — Adds `key_corrections`, `admin_correct_answer_key`, `admin_void_question`, and race-free `admin_update_exam` / `admin_set_exam_published` / `admin_delete_exam` RPCs.
15. `supabase/migrations/20261217000015_perf_pagination_and_home_rpc.sql` — Adds trigram GIN search indexes, pagination indexes, and bounded `get_student_home_summary()` RPC.
16. `supabase/migrations/20261217000016_question_length_limits.sql` — Adds `NOT VALID` + `VALIDATE` length CHECK constraints (`2000` chars question, `500` chars options) on `public.questions`.
17. `supabase/migrations/20261217000017_audit_logs_and_heartbeat.sql` — Adds append-only `audit_logs`, `write_audit(...)`, `job_heartbeat`, `get_finalize_heartbeat_status()`, and transactional audit hooks on sensitive RPCs.

#### Optional: Enable `pg_cron` for Automatic Expired-Attempt Finalization

1. In **Supabase Dashboard -> Database -> Extensions**, search for **`pg_cron`** and enable it.
2. If you enabled `pg_cron` **after** running migration `10`, run this once in the **SQL Editor** to register the every-minute job:
   ```sql
   select cron.schedule(
     'finalize-expired-exam-attempts',
     '* * * * *',
     'select public.finalize_all_expired();'
   );
   ```
   *(If `pg_cron` is not enabled, lazy finalization via `finalize_expired_attempts` still runs automatically whenever results or attempts are read.)*

#### Verify

- Confirm in **Storage -> Buckets** that `notes` exists and is marked **Private**.
- Check **Database -> Advisors** for zero RLS or security warnings.
- Run `npx supabase migration list` (if using CLI) and confirm migrations `01`–`09` are all applied.
- After deploying to Vercel (Step 3), verify `GET https://<your-domain>/api/health` returns `200 OK` with `"ok": true`, `"db": "up"`, and `"schemaVersion": "9"` matching `"expectedSchemaVersion": "9"`.

### 1.2 Create the Owner (`admin`) Account

In the production Supabase project:

1. Go to **Authentication -> Users -> Add user -> Create new user**.
2. Enter the owner's real email address and a strong password, keep **Auto Confirm User** checked, and click **Create user**.
3. Run this in the **SQL Editor** (replace the email and full name):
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

---

## 2. Configure Supabase Auth Settings

In your **production** Supabase Dashboard:

1. **Disable public self sign-ups**:
   - Go to **Authentication -> Providers -> Email** (or **Authentication -> Sign In / Providers**) and turn **OFF** *"Allow new users to sign up"* / *"Enable Sign Ups"*.
2. **Minimum password length**:
   - Set **Minimum password length** to **8** (matching the student creation and change-password forms).
3. **Custom Access Token Hook** *(reduces per-request profile lookups in the proxy)*:
   - Go to **Authentication -> Hooks -> Customize Access Token (JWT) hook**.
   - Select **Postgres Function** and choose `public.custom_access_token_hook`.
   - Save. New/refreshed JWTs will carry `user_role` and `is_active` claims.
4. **Owner TOTP MFA & Leaked Password Protection**:
   - Enable **TOTP Multi-Factor Authentication** for the owner (`admin`) account under **Authentication -> Multi-Factor** (and enroll an authenticator app on your owner account in Supabase Auth).
   - If your Supabase plan supports it, enable **Prevent use of leaked passwords** under **Authentication -> Providers -> Email / Password Security**.
5. **Site URL & Redirect URLs**:
   - Go to **Authentication -> URL Configuration**.
   - Set **Site URL** to your production Vercel URL (for example `https://your-college-lms.vercel.app` or your custom domain `https://lms.yourcollege.lk`).
   - Add `https://your-college-lms.vercel.app/**` (and your custom domain `https://lms.yourcollege.lk/**`) to **Redirect URLs**.

---

## 3. Deploy to Vercel

1. Sign in to [Vercel](https://vercel.com) and click **Add New... -> Project**.
2. Import the GitHub repository (`sharfrasaqsan/tutorial-lms`).
3. Leave the Framework Preset as **Next.js** and Root Directory as `./`.
4. Under **Environment Variables**, add the **3 variables** from your **production** Supabase project (**Project Settings -> API Keys**):
   - `NEXT_PUBLIC_SUPABASE_URL` — Production project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Production publishable/anon key
   - `SUPABASE_SERVICE_ROLE_KEY` — Production secret/service-role key *(server-only; never prefix with `NEXT_PUBLIC_`)*
   - `NEXT_PUBLIC_SENTRY_DSN` *(optional)* — Sentry DSN for error tracking (PII disabled; omit to leave Sentry as a no-op)
5. Click **Deploy**.
6. Record your production URL (for example `https://tutorial-lms.vercel.app` or your attached custom domain) and verify:
   - `GET https://<your-domain>/api/health` returns `200 OK` with `{ "ok": true, "serverTime": "...", "db": "up", "schemaVersion": "9", "expectedSchemaVersion": "9", "finalizerStatus": "ok", "lastFinalizerRunAt": "..." }`.
   - `GET https://<your-domain>/robots.txt` returns `User-agent: *` / `Disallow: /`.
   - Response headers include `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 4. Backup Routine

### Weekly App-Level CSV Exports (Owner)
- **Exam results**: Open `/admin/marks?tab=online`, select each exam, and click **Export CSV** to save a local copy of student scores and submission timestamps.
- **Student roster**: In **Supabase Dashboard -> Table Editor -> `profiles`**, use **Export -> Export to CSV** (filter `role = 'student'`) to archive student IDs, names, and active status.

### Full Database & Storage Backups
- **Automated backups**: On Supabase Pro, enable daily automated backups + Point-in-Time Recovery (PITR) under **Project Settings -> Database -> Backups**.
- **Manual SQL dump (Free or Pro)**: Run via the Supabase CLI from a secure machine before major changes or at the end of each term:
  ```bash
  npx supabase link --project-ref <prod-project-ref>
  npx supabase db dump -f backups/lms-$(date +%F).sql
  ```
- **Storage PDFs**: Keep the original PDFs uploaded to `/admin/notes` in a local/Google Drive folder organized by class so notes can always be re-uploaded if needed.
