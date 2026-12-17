import "server-only";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";

export interface AnalyticsClassOption {
  id: string;
  name: string;
  academicYear: number;
}

export interface AnalyticsExamOption {
  id: string;
  title: string;
  classId: string;
  className: string;
  opensLabel: string;
}

export interface ExamTrendPoint {
  exam_id: string;
  title: string;
  class_name: string;
  opens_at: string;
  opensLabel: string;
  submitted_count: number;
  avg_percent: number;
}

export interface AtRiskStudentItem {
  student_id: string;
  full_name: string;
  student_code: string | null;
  class_name: string;
  latest_exam_title: string;
  latest_percent: number;
  average_percent: number;
  drop_points: number;
}

export interface HistogramBucket {
  bucket: string;
  count: number;
}

export interface QuestionAnalyticsRow {
  question_id: string;
  position: number;
  question_text: string;
  void_policy: "award_all" | "exclude" | null;
  correct_option: "A" | "B" | "C" | "D";
  total_responses: number;
  correct_count: number;
  difficulty_pct: number;
  most_chosen_wrong_option: "A" | "B" | "C" | "D" | null;
  most_chosen_wrong_count: number;
  discrimination_index: number | null;
}

export interface ExamAnalyticsData {
  summary: {
    submitted_count: number;
    avg_percent: number;
    highest_percent: number;
    lowest_percent: number;
  };
  histogram: HistogramBucket[];
  questions: QuestionAnalyticsRow[];
}

export async function fetchAdminAnalyticsPageData({
  classId,
  examId,
}: {
  classId: string | null;
  examId: string | null;
}): Promise<{
  classes: AnalyticsClassOption[];
  exams: AnalyticsExamOption[];
  selectedClassId: string | null;
  selectedExamId: string | null;
  examTrend: ExamTrendPoint[];
  atRiskStudents: AtRiskStudentItem[];
  examAnalytics: ExamAnalyticsData | null;
}> {
  const supabase = await createClient();

  const [classesRes, examsRes, classAnalyticsRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .eq("is_archived", false)
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("exams")
      .select("id, title, class_id, opens_at, classes(name)")
      .order("opens_at", { ascending: false })
      .limit(200),
    supabase.rpc("admin_class_analytics", {
      p_class_id: classId,
    }),
  ]);

  if (classesRes.error || examsRes.error || classAnalyticsRes.error) {
    await logError(
      "admin.analytics.load",
      classesRes.error ?? examsRes.error ?? classAnalyticsRes.error,
      { classId: classId ?? "all" }
    );
    throw new Error("Failed to load analytics.");
  }

  const classes: AnalyticsClassOption[] = (classesRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    academicYear: c.academic_year,
  }));

  const rawExams = (examsRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    class_id: string;
    opens_at: string;
    classes: { name: string } | null;
  }>;

  const exams: AnalyticsExamOption[] = rawExams
    .filter((e) => !classId || e.class_id === classId)
    .map((e) => ({
      id: e.id,
      title: e.title,
      classId: e.class_id,
      className: e.classes?.name ?? "Class",
      opensLabel: formatColomboDate(e.opens_at),
    }));

  const selectedExamId =
    (examId && exams.some((e) => e.id === examId) ? examId : null) ??
    exams[0]?.id ??
    null;

  let examAnalytics: ExamAnalyticsData | null = null;
  if (selectedExamId) {
    const { data: examData, error: examErr } = await supabase.rpc(
      "admin_exam_analytics",
      { p_exam_id: selectedExamId }
    );
    if (examErr) {
      await logError("admin.analytics.exam", examErr, {
        examId: selectedExamId,
      });
      throw new Error("Failed to load per-exam analytics.");
    }
    examAnalytics = (examData ?? null) as ExamAnalyticsData | null;
  }

  const classPayload = (classAnalyticsRes.data ?? {}) as {
    exam_trend?: Array<Omit<ExamTrendPoint, "opensLabel">>;
    at_risk_students?: AtRiskStudentItem[];
  };

  const examTrend: ExamTrendPoint[] = (classPayload.exam_trend ?? []).map(
    (pt) => ({
      ...pt,
      opensLabel: formatColomboDate(pt.opens_at),
    })
  );

  return {
    classes,
    exams,
    selectedClassId: classId,
    selectedExamId,
    examTrend,
    atRiskStudents: classPayload.at_risk_students ?? [],
    examAnalytics,
  };
}
