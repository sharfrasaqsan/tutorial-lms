-- ============================================================================
-- Migration 23: Web Push Subscriptions & Note-Published Outbox Trigger
-- ============================================================================

-- 1. Web Push subscriptions table (per-user RLS; service_role sends pushes)
create table if not exists public.push_subscriptions (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (btrim(endpoint) <> ''),
  p256dh text not null check (btrim(p256dh) <> ''),
  auth text not null check (btrim(auth) <> ''),
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own
  on public.push_subscriptions
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.push_subscriptions from public, anon;
grant select, insert, delete on table public.push_subscriptions to authenticated;
grant all on table public.push_subscriptions to service_role;

-- 2. Extend notification_outbox event_type to include 'note_published'
alter table public.notification_outbox
  drop constraint if exists notification_outbox_event_type_check;

alter table public.notification_outbox
  add constraint notification_outbox_event_type_check
  check (
    event_type in (
      'note_published',
      'exam_published',
      'exam_opens_soon',
      'result_available',
      'password_reset'
    )
  );

-- 3. Trigger: enqueue outbox notification when a new PDF note is uploaded
create or replace function public._trg_enqueue_note_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student record;
begin
  for v_student in
    select en.student_id
    from public.enrollments en
    where en.class_id = new.class_id
  loop
    perform public._enqueue_student_notification(
      v_student.student_id,
      'note_published',
      'New class note: ' || new.title,
      'A new PDF note "' || new.title || '" has been uploaded. Sign in to Tutorial College LMS to open it.',
      'note_published:' || new.id::text || ':' || v_student.student_id::text
    );
  end loop;
  return new;
end;
$$;

revoke execute on function public._trg_enqueue_note_published() from public, anon, authenticated;

drop trigger if exists trg_notes_notify_published on public.notes;
create trigger trg_notes_notify_published
  after insert on public.notes
  for each row
  execute function public._trg_enqueue_note_published();
