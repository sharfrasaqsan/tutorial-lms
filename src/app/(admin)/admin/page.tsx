import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { EmptyState, PageHeader } from "@/components/ui";
import { COLLEGE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: `Dashboard — ${COLLEGE_NAME}`,
};

export default function AdminDashboardPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Dashboard"
        description="Overview of active students, classes, scheduled exams, and recent marks."
      />
      <EmptyState
        icon={<NavIcon name="dashboard" />}
        title="No college activity yet"
        description="Create your first class and add student accounts to begin uploading notes and scheduling exams."
      />
    </>
  );
}
