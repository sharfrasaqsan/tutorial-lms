# Notification Outbox & Edge Function Setup

## Overview

Events are queued into `public.notification_outbox` in Postgres and processed by the Supabase Edge Function [supabase/functions/process-notifications/index.ts](file:///d:/Next Projects/tutorial-lms/supabase/functions/process-notifications/index.ts).

Supported events:
1. `exam_published` — queued via DB trigger when `exams.is_published` changes to `true` (and sent via Web Push to subscribed students).
2. `exam_opens_soon` — queued by `enqueue_upcoming_exam_reminders()` for published exams opening within 30 minutes.
3. `result_available` — queued via DB trigger when an attempt's `submitted_at` is set.
4. `password_reset` — queued by `admin_enqueue_password_reset_notification(student_id)` after an admin resets a student's password.
5. `note_published` — queued via DB trigger when a new row is inserted into `public.notes` (and sent via Web Push to subscribed students).

## Security & Opt-Out Guarantees

- **Opt-out respected**: Students with `notify_by = 'none'` (default) or `is_active = false` never receive outbox rows.
- **No secrets in client**: `notification_outbox` has RLS enabled (admin `SELECT` only; `service_role` writes/processes). Provider keys live only in Supabase Edge Function secrets.
- **No sensitive content**: Notification subjects and bodies never contain passwords, temporary passwords, tokens, or answer keys.
- **Rate-limited**: `claim_pending_notifications(25)` claims at most 25 rows per run with `FOR UPDATE SKIP LOCKED` and exponential retry backoff (max 5 attempts).

## Provider Setup (Supabase Edge Function)

1. Deploy the Edge Function:
   ```bash
   npx supabase functions deploy process-notifications
   ```
2. Set Edge Function secrets (server-only, never in Next.js `NEXT_PUBLIC_*`):
   - `RESEND_API_KEY` — Resend API key for email delivery.
   - `NOTIFICATION_FROM_EMAIL` — Verified sender address (e.g., `noreply@yourcollege.lk`).
   - `NOTIFICATION_WORKER_SECRET` — Shared bearer secret required on `POST` calls to the function.
3. Schedule the worker every 5 minutes (e.g., via Supabase Cron / `pg_cron` + `pg_net`, or GitHub Actions / external cron calling `POST https://<project-ref>.supabase.co/functions/v1/process-notifications` with `Authorization: Bearer <NOTIFICATION_WORKER_SECRET>`).
4. **SMS / WhatsApp**: The Edge Function ships with `NoopMessagingProvider` implementing `MessagingProvider`. To enable SMS or WhatsApp, replace `NoopMessagingProvider` in `supabase/functions/process-notifications/index.ts` with your Twilio / Meta Cloud API adapter and set its API secret in Supabase Edge Function secrets.

## Browser / PWA Web Push Setup (VAPID)

Students can opt in on `/account` to receive browser/PWA push notifications when new notes are uploaded or an exam is scheduled.

1. Generate a VAPID key pair once:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Add the three environment variables to `.env.local` and your Vercel project settings:
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` — Public VAPID key (safe for the browser).
   - `VAPID_PRIVATE_KEY` — Private VAPID key (**server-only**, never prefix with `NEXT_PUBLIC_`).
   - `VAPID_SUBJECT` — Contact URI such as `mailto:admin@yourcollege.lk`.
3. If VAPID keys are not configured, Web Push sending is a clean no-op and `/account` shows that push alerts are not configured yet.
4. Expired or unsubscribed browser endpoints (`404`/`410` from the push service) are automatically deleted from `public.push_subscriptions`.
