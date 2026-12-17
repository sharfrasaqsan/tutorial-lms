import "server-only";
import * as webpush from "web-push";
import { logError } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@tutorial-lms.invalid";

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function sendPushToClassStudents(
  classId: string,
  payload: {
    title: string;
    body: string;
    url: string;
  }
): Promise<void> {
  if (!ensureVapidConfigured()) {
    return;
  }

  try {
    const admin = createAdminClient();

    const { data: enrollments, error: enrErr } = await admin
      .from("enrollments")
      .select("student_id, profiles!inner(is_active, role)")
      .eq("class_id", classId)
      .eq("profiles.is_active", true)
      .eq("profiles.role", "student");

    if (enrErr || !enrollments || enrollments.length === 0) {
      if (enrErr) {
        await logError("push.enrollments", enrErr, { classId });
      }
      return;
    }

    const studentIds = Array.from(
      new Set(enrollments.map((row) => row.student_id as string))
    );

    const { data: subs, error: subErr } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .in("user_id", studentIds);

    if (subErr || !subs || subs.length === 0) {
      if (subErr) {
        await logError("push.subscriptions", subErr, { classId });
      }
      return;
    }

    const notificationJson = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url,
    });

    const staleIds: number[] = [];

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            notificationJson
          );
        } catch (err) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id as number);
          } else {
            await logError("push.send", err, { classId });
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await admin.from("push_subscriptions").delete().in("id", staleIds);
    }
  } catch (err) {
    await logError("push.unexpected", err, { classId });
  }
}
