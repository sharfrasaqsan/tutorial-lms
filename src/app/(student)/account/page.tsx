import { Suspense } from "react";
import type { Metadata } from "next";
import { Badge, Card, ListSkeleton, PageHeader } from "@/components/ui";
import { PushNotificationToggle } from "@/components/pwa/PushNotificationToggle";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata: Metadata = {
  title: `Account — ${COLLEGE_NAME}`,
};

async function StudentAccountContent({
  searchParams,
}: {
  searchParams: Promise<{ forced?: string }>;
}) {
  const [profile, resolvedParams] = await Promise.all([
    requireStudent({ allowMustChangePassword: true }),
    searchParams,
  ]);

  const mustChange =
    profile.must_change_password || resolvedParams.forced === "1";

  return (
    <div className="flex flex-col gap-5">
      {profile.must_change_password ? (
        <div
          role="alert"
          className="rounded-card border border-accent bg-accent/10 px-4 py-3.5 text-sm font-medium text-ink"
        >
          <span className="font-semibold text-accent">
            Password change required:
          </span>{" "}
          You must set a new personal password before accessing your classes,
          notes, or exams.
        </div>
      ) : null}

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted">
            Student profile
          </p>
          <p className="mt-1 font-display text-lg font-semibold text-ink">
            {profile.full_name}
          </p>
          <p className="text-sm text-muted">
            Student ID: {profile.student_code ?? "—"}
          </p>
        </div>
        <Badge variant={profile.is_active ? "teal" : "muted"}>
          {profile.is_active ? "Active" : "Inactive"}
        </Badge>
      </Card>

      <PushNotificationToggle />

      <ChangePasswordForm mustChangePassword={mustChange} />
    </div>
  );
}

export default function StudentAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ forced?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Student Portal"
        title="Account"
        description="Manage your student password and account security."
      />
      <Suspense fallback={<ListSkeleton rows={2} label="Loading account" />}>
        <StudentAccountContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
