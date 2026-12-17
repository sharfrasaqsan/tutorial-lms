import { NextResponse } from "next/server";
import { EXPECTED_SCHEMA_VERSION } from "@/lib/constants";
import { logError } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";

interface HeartbeatStatus {
  lastRunAt?: string | null;
  isStale?: boolean;
}

export async function GET() {
  const serverTime = new Date().toISOString();
  let db: "up" | "down" = "down";
  let schemaVersion: string | null = null;
  let finalizerStatus: "ok" | "stale" = "ok";
  let lastFinalizerRunAt: string | null = null;

  try {
    const admin = createAdminClient();

    const [pingRes, versionRes, heartbeatRes] = await Promise.all([
      admin.from("schema_meta").select("key").limit(1),
      admin.rpc("get_schema_version"),
      admin.rpc("get_finalize_heartbeat_status"),
    ]);

    if (!pingRes.error) {
      db = "up";
    } else {
      await logError("api.health.ping", pingRes.error);
    }

    if (!versionRes.error && typeof versionRes.data === "string") {
      schemaVersion = versionRes.data;
    } else if (versionRes.error) {
      await logError("api.health.schema_version", versionRes.error);
    }

    if (!heartbeatRes.error && heartbeatRes.data && typeof heartbeatRes.data === "object") {
      const hb = heartbeatRes.data as HeartbeatStatus;
      lastFinalizerRunAt = typeof hb.lastRunAt === "string" ? hb.lastRunAt : null;
      finalizerStatus = hb.isStale ? "stale" : "ok";
    } else if (heartbeatRes.error) {
      await logError("api.health.heartbeat", heartbeatRes.error);
    }
  } catch (err) {
    await logError("api.health.unexpected", err);
  }

  const ok =
    db === "up" &&
    schemaVersion === EXPECTED_SCHEMA_VERSION &&
    finalizerStatus === "ok";

  return NextResponse.json(
    {
      ok,
      serverTime,
      db,
      schemaVersion,
      expectedSchemaVersion: EXPECTED_SCHEMA_VERSION,
      finalizerStatus,
      lastFinalizerRunAt,
    },
    {
      status: ok ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
