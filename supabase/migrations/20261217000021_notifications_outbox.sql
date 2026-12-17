-- ============================================================================
-- Migration 21: Student Contact Preferences & Notification Outbox
-- ============================================================================

-- 1. Optional per-student contact fields on public.profiles
alter table public.profiles
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists notify_by text not null default 'none'
    check (notify_by in ('none', 'email', 'sms', 'whatsapp', 'all'));

-- 2. Notification outbox table (RLS: admin SELECT only; service_role processes)
create table if not exists public.notification_outbox (
  id bigserial primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'exam_published',
      'exam_opens_soon',
      'result_available',
      'password_reset'
    )
  ),
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  destination text not null check (btrim(destination) <> ''),
  subject text not null check (btrim(subject) <> ''),
  body text not null check (btrim(body) <> ''),
  dedupe_key text unique,
  status text not null default 'pending' check (
    status in ('pending', 'sent', 'failed', 'skipped')
  ),
  attempts integer not null default 0,
  last_error text,
  scheduled_for timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_outbox_pending
  on public.notification_outbox (scheduled_for asc, id asc)
  where status = 'pending';

create index if not exists idx_notification_outbox_recipient
  on public.notification_outbox (recipient_id, created_at desc);

alter table public.notification_outbox enable row level security;

drop policy if exists notification_outbox_admin_select on public.notification_outbox;
create policy notification_outbox_admin_select
  on public.notification_outbox
  for select
  to authenticated
  using ((select public.is_admin()));

revoke all on table public.notification_outbox from public, anon, authenticated;
grant select on table public.notification_outbox to authenticated;
grant all on table public.notification_outbox to service_role;

-- 3. Internal helper: enqueue notification respecting student opt-out & channels
--    NEVER include passwords or answer keys in p_subject or p_body.
create or replace function public._enqueue_student_notification(
  p_student_id uuid,
  p_event_type text,
  p_subject text,
  p_body text,
  p_dedupe_key text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_inserted integer := 0;
begin
  select
    p.is_active,
    p.role,
    p.notify_by,
    nullif(btrim(coalesce(p.contact_email, '')), '') as email,
    nullif(btrim(coalesce(p.contact_phone, '')), '') as phone
  into v_profile
  from public.profiles p
  where p.id = p_student_id;

  if not found or not v_profile.is_active or v_profile.role <> 'student' then
    return 0;
  end if;

  if v_profile.notify_by = 'none' then
    return 0;
  end if;

  if v_profile.notify_by in ('email', 'all') and v_profile.email is not null then
    insert into public.notification_outbox (
      recipient_id,
      event_type,
      channel,
      destination,
      subject,
      body,
      dedupe_key
    )
    values (
      p_student_id,
      p_event_type,
      'email',
      v_profile.email,
      p_subject,
      p_body,
      case when p_dedupe_key is not null then p_dedupe_key || ':email' else null end
    )
    on conflict (dedupe_key) do nothing;

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end if;

  if v_profile.notify_by in ('sms', 'all') and v_profile.phone is not null then
    insert into public.notification_outbox (
      recipient_id,
      event_type,
      channel,
      destination,
      subject,
      body,
      dedupe_key
    )
    values (
      p_student_id,
      p_event_type,
      'sms',
      v_profile.phone,
      p_subject,
      p_body,
      case when p_dedupe_key is not null then p_dedupe_key || ':sms' else null end
    )
    on conflict (dedupe_key) do nothing;

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end if;

  if v_profile.notify_by = 'whatsapp' and v_profile.phone is not null then
    insert into public.notification_outbox (
      recipient_id,
      event_type,
      channel,
      destination,
      subject,
      body,
      dedupe_key
    )
    values (
      p_student_id,
      p_event_type,
      'whatsapp',
      v_profile.phone,
      p_subject,
      p_body,
      case when p_dedupe_key is not null then p_dedupe_key || ':whatsapp' else null end
    )
    on conflict (dedupe_key) do nothing;

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end if;

  return v_inserted;
end;
$$;

revoke execute on function public._enqueue_student_notification(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public._enqueue_student_notification(uuid, text, text, text, text) to service_role;

-- 4. Event triggers: exam_published and result_available
create or replace function public._trg_enqueue_exam_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student record;
begin
  if old.is_published = false and new.is_published = true then
    for v_student in
      select en.student_id
      from public.enrollments en
      where en.class_id = new.class_id
    loop
      perform public._enqueue_student_notification(
        v_student.student_id,
        'exam_published',
        'New exam scheduled: ' || new.title,
        'A new online MCQ exam "' || new.title || '" has been published. Sign in to Tutorial College LMS to check the schedule.',
        'exam_published:' || new.id::text || ':' || v_student.student_id::text
      );
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function public._trg_enqueue_exam_published() from public, anon, authenticated;

drop trigger if exists trg_exams_notify_published on public.exams;
create trigger trg_exams_notify_published
  after update of is_published on public.exams
  for each row
  when (old.is_published = false and new.is_published = true)
  execute function public._trg_enqueue_exam_published();

create or replace function public._trg_enqueue_result_available()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exam_title text;
begin
  if old.submitted_at is null and new.submitted_at is not null then
    select e.title
      into v_exam_title
    from public.exams e
    where e.id = new.exam_id;

    perform public._enqueue_student_notification(
      new.student_id,
      'result_available',
      'Exam result available: ' || coalesce(v_exam_title, 'Online Exam'),
      'Your result for "' || coalesce(v_exam_title, 'Online Exam') || '" is now available. Sign in to Tutorial College LMS to view your score.',
      'result_available:' || new.id::text
    );
  end if;
  return new;
end;
$$;

revoke execute on function public._trg_enqueue_result_available() from public, anon, authenticated;

drop trigger if exists trg_attempts_notify_result on public.attempts;
create trigger trg_attempts_notify_result
  after update of submitted_at on public.attempts
  for each row
  when (old.submitted_at is null and new.submitted_at is not null)
  execute function public._trg_enqueue_result_available();

-- 5. Admin/service RPC for password reset notification (NO password included)
create or replace function public.admin_enqueue_password_reset_notification(
  p_student_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
    or public.is_admin()
  ) then
    raise exception 'Admin access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  return public._enqueue_student_notification(
    p_student_id,
    'password_reset',
    'Your LMS password was reset',
    'Your Tutorial College LMS password was reset by your teacher. Please ask your teacher for your temporary password and sign in to set a new password.',
    'password_reset:' || p_student_id::text || ':' || to_char(now(), 'YYYYMMDDHH24MI')
  );
end;
$$;

revoke execute on function public.admin_enqueue_password_reset_notification(uuid) from public, anon;
grant execute on function public.admin_enqueue_password_reset_notification(uuid) to authenticated, service_role;

-- 6. Upcoming exam reminder job (30 minutes before opens_at)
create or replace function public.enqueue_upcoming_exam_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_row record;
  v_total integer := 0;
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  for v_row in
    select
      e.id as exam_id,
      e.title as exam_title,
      en.student_id
    from public.exams e
    join public.enrollments en
      on en.class_id = e.class_id
    where e.is_published = true
      and e.opens_at > now()
      and e.opens_at <= now() + interval '30 minutes'
  loop
    v_total := v_total + public._enqueue_student_notification(
      v_row.student_id,
      'exam_opens_soon',
      'Exam opens in 30 minutes: ' || v_row.exam_title,
      'Your exam "' || v_row.exam_title || '" opens within 30 minutes. Please be ready to sign in.',
      'exam_opens_soon:' || v_row.exam_id::text || ':' || v_row.student_id::text
    );
  end loop;

  return v_total;
end;
$$;

revoke execute on function public.enqueue_upcoming_exam_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_upcoming_exam_reminders() to service_role;

-- 7. Rate-limited batch claim RPC for the Edge Function worker (service_role only)
create or replace function public.claim_pending_notifications(
  p_limit integer default 25
)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_clamped integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  if not (
    v_jwt_role = 'service_role'
    or current_user in ('postgres', 'service_role', 'supabase_admin')
  ) then
    raise exception 'Service role access required.'
      using errcode = 'P0001', detail = 'ADMIN_REQUIRED';
  end if;

  return query
  with picked as (
    select o.id
    from public.notification_outbox o
    where o.status = 'pending'
      and o.scheduled_for <= now()
      and o.attempts < 5
    order by o.scheduled_for asc, o.id asc
    limit v_clamped
    for update skip locked
  )
  update public.notification_outbox target
     set attempts = target.attempts + 1
    from picked
   where target.id = picked.id
  returning target.*;
end;
$$;

revoke execute on function public.claim_pending_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_pending_notifications(integer) to service_role;
