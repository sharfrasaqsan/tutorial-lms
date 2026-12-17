import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDateTime } from "@/lib/utils/datetime";
import { parsePaginationParams } from "@/lib/utils/pagination";
import { ActivityLogView, type ActivityLogItem } from "./ActivityLogView";

export const metadata: Metadata = {
  title: `Activity Log — ${COLLEGE_NAME}`,
};

const ACTIVITY_PAGE_SIZE = 50;

interface RawAuditRow {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  created_at: string;
}

async function ActivityLogContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);

  const rawAction = Array.isArray(resolvedParams.action)
    ? resolvedParams.action[0]
    : resolvedParams.action;
  const selectedAction = typeof rawAction === "string" ? rawAction.trim() : "";

  const rawDate = Array.isArray(resolvedParams.date)
    ? resolvedParams.date[0]
    : resolvedParams.date;
  const selectedDate =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())
      ? rawDate.trim()
      : "";

  const { page, pageSize, from, to } = parsePaginationParams(
    resolvedParams,
    ACTIVITY_PAGE_SIZE
  );

  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity, entity_id, before, after, created_at", {
      count: "exact",
    });

  if (selectedAction) {
    query = query.eq("action", selectedAction);
  }

  if (selectedDate) {
    const startIso = new Date(`${selectedDate}T00:00:00+05:30`).toISOString();
    const endIso = new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString();
    query = query.gte("created_at", startIso).lte("created_at", endIso);
  }

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    await logError("admin.activity.list", error, { page });
    throw new Error("Failed to load activity log.");
  }

  const rows = (data ?? []) as RawAuditRow[];
  const actorIds = Array.from(
    new Set(
      rows
        .map((r) => r.actor_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );

  const actorMap = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: actors, error: actorsError } = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .in("id", actorIds);

    if (actorsError) {
      await logError("admin.activity.actors", actorsError);
    } else {
      for (const actor of (actors ?? []) as Array<{
        id: string;
        full_name: string;
        role: string;
      }>) {
        actorMap.set(
          actor.id,
          actor.role === "admin" ? `${actor.full_name} (Teacher)` : actor.full_name
        );
      }
    }
  }

  const items: ActivityLogItem[] = rows.map((row) => ({
    id: row.id,
    actorName: row.actor_id
      ? (actorMap.get(row.actor_id) ?? "Admin")
      : "System",
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    before: row.before,
    after: row.after,
    createdAtLabel: formatColomboDateTime(row.created_at),
  }));

  return (
    <ActivityLogView
      items={items}
      totalCount={count ?? items.length}
      currentPage={page}
      pageSize={pageSize}
      selectedAction={selectedAction}
      selectedDate={selectedDate}
    />
  );
}

export default function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Log"
        description="Append-only audit trail of attempt reopens, key corrections, paper marks, deletions, and account changes."
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <ActivityLogContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
