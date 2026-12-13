# Production Deployment Guide

Follow these steps to deploy the Tutorial College Learning Platform to **Vercel** with a dedicated **Supabase Production** project.

---

## 1. Create a Separate Supabase Production Project

**Do not reuse your development Supabase project.** Create a brand-new project in the Supabase Dashboard (prefer a region close to Sri Lanka, such as **Singapore `ap-southeast-1`** or **Mumbai `ap-south-1`**).

### 1.1 Run Database & Storage Migrations

Open **Supabase Dashboard -> SQL Editor** in your **production** project and run each file in `supabase/migrations/` in exact order:

1. `supabase/migrations/20261213000001_schema.sql` — Tables, constraints, indexes, `next_student_code(year)`.
2. `supabase/migrations/20261213000002_rls_policies.sql` — `is_admin()`, `is_active_student()`, profile guard trigger, RLS policies.
3. `supabase/migrations/20261213000003_exam_rpcs.sql` — `calc_percentage`, `attempt_results`, and exam attempt RPCs.
4. `supabase/migrations/20261213000004_notes_storage.sql` — Creates the **private `notes` Storage bucket** (`public = false`, `10 MB` limit, `application/pdf` only) and `storage.objects` RLS policies.
5. `supabase/migrations/20261213000005_admin_exam_questions_rpc.sql` — Transactional admin question management RPCs.
6. `supabase/migrations/20261213000006_student_exam_question_counts_rpc.sql` — Student-safe published exam question count RPC.

Verify in **Storage -> Buckets** that `notes` exists and is marked **Private**, and check **Database -> Advisors** for zero RLS or security warnings.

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
   - Set **Minimum password length** to **8** (or at least **6** to match the student creation form).
3. **Site URL & Redirect URLs**:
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
5. Click **Deploy**.
6. Record your production URL (for example `https://tutorial-lms.vercel.app` or your attached custom domain) and verify:
   - `GET https://<your-domain>/api/health` returns `200 OK` with `{ "ok": true, "serverTime": "..." }`.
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
