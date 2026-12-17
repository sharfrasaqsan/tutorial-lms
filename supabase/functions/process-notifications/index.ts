// Supabase Edge Function: process-notifications
// Runs on a schedule (e.g. every 5 minutes via Supabase Cron or external scheduler)
// to enqueue 30-minute exam reminders and deliver pending notification_outbox items.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";

interface OutboxRow {
  id: number;
  recipient_id: string;
  event_type: string;
  channel: "email" | "sms" | "whatsapp";
  destination: string;
  subject: string;
  body: string;
  attempts: number;
}

interface MessagingProvider {
  send(msg: {
    channel: "sms" | "whatsapp";
    to: string;
    body: string;
  }): Promise<{ ok: boolean; skipped?: boolean; error?: string }>;
}

/**
 * Default no-op SMS/WhatsApp provider. Replace with Twilio / Meta Cloud API
 * implementation when SMS or WhatsApp delivery is configured.
 */
class NoopMessagingProvider implements MessagingProvider {
  async send(msg: {
    channel: "sms" | "whatsapp";
    to: string;
    body: string;
  }): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    void msg;
    return { ok: true, skipped: true };
  }
}

async function sendEmailViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
    }),
  });

  if (!res.ok) {
    return { ok: false, error: `Email provider HTTP ${res.status}` };
  }
  return { ok: true };
}

const MAX_BATCH_PER_RUN = 25;

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const expectedSecret = Deno.env.get("NOTIFICATION_WORKER_SECRET");
  if (expectedSecret) {
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader !== `Bearer ${expectedSecret}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { ok: false, error: "Missing Supabase service configuration" },
      { status: 500 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Enqueue upcoming 30-minute exam reminders
  const { error: reminderErr } = await admin.rpc(
    "enqueue_upcoming_exam_reminders"
  );
  if (reminderErr) {
    console.error("enqueue_upcoming_exam_reminders failed");
  }

  // 2. Claim bounded batch (rate-limited to MAX_BATCH_PER_RUN per invocation)
  const { data: claimed, error: claimErr } = await admin.rpc(
    "claim_pending_notifications",
    { p_limit: MAX_BATCH_PER_RUN }
  );

  if (claimErr) {
    return Response.json(
      { ok: false, error: "Failed to claim notifications" },
      { status: 500 }
    );
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim() || "";
  const fromEmail =
    Deno.env.get("NOTIFICATION_FROM_EMAIL")?.trim() ||
    "noreply@tutorial-lms.invalid";
  const messagingProvider: MessagingProvider = new NoopMessagingProvider();

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of (claimed ?? []) as OutboxRow[]) {
    if (row.channel === "email") {
      if (!resendApiKey) {
        await admin
          .from("notification_outbox")
          .update({
            status: "skipped",
            last_error: "RESEND_API_KEY not configured",
          })
          .eq("id", row.id);
        skipped += 1;
        continue;
      }

      const result = await sendEmailViaResend({
        apiKey: resendApiKey,
        from: fromEmail,
        to: row.destination,
        subject: row.subject,
        text: row.body,
      });

      if (result.ok) {
        await admin
          .from("notification_outbox")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("id", row.id);
        sent += 1;
      } else {
        const nextDelayMinutes = Math.min(60, row.attempts * 5);
        await admin
          .from("notification_outbox")
          .update({
            status: row.attempts >= 5 ? "failed" : "pending",
            scheduled_for: new Date(
              Date.now() + nextDelayMinutes * 60_000
            ).toISOString(),
            last_error: result.error ?? "Delivery failed",
          })
          .eq("id", row.id);
        failed += 1;
      }
    } else {
      const result = await messagingProvider.send({
        channel: row.channel,
        to: row.destination,
        body: row.body,
      });

      if (result.skipped) {
        await admin
          .from("notification_outbox")
          .update({
            status: "skipped",
            last_error: "Messaging provider is no-op",
          })
          .eq("id", row.id);
        skipped += 1;
      } else if (result.ok) {
        await admin
          .from("notification_outbox")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("id", row.id);
        sent += 1;
      } else {
        failed += 1;
      }
    }
  }

  return Response.json({
    ok: true,
    processed: (claimed ?? []).length,
    sent,
    skipped,
    failed,
  });
});
