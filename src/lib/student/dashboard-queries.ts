import "server-only";
import { connection } from "next/server";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import {
  formatColomboDate,
  formatColomboDateTime,
  formatDateOnly,
} from "@/lib/utils/datetime";
import { formatFileSize, formatPercent } from "@/lib/utils/format";

export interface StudentClassRef {
  id: string;
  name: string;
  academicYear: number;
}

export interface StudentNextExamItem {
  examId: string;
  title: string;
  className: string;
  academicYear: number;
  opensAt: string;
  closesAt: string;
  opensLabel: string;
  closesLabel: string;
  durationMinutes: number;
  actionKind: "continue" | "start" | "upcoming";
  attemptId: string | null;
}

export interface StudentMarkListItem {
  id: string;
  type: "Online" | "Paper";
  title: string;
  classId: string;
  className: string;
  academicYear: number;
  dateLabel: string;
  shortDateLabel: string;
  sortDateMs: number;
  isAbsent: boolean;
  percentage: number | null;
  percentageLabel: string;
  detailLabel: string;
  attemptId: string | null;
}

export interface StudentRecentNoteItem {
  id: string;
  title: string;
  className: string;
  fileSizeLabel: string;
  uploadedDateLabel: string;
}

interface RawSubmittedOrActiveAttempt {
  id: string;
  exam_id: string;
  deadline_at: string;
  submitted_at: string | null;
  correct_count: number | null;
  total_questions: number | null;
  exams: {
    id: string;
    class_id: string;
    title: string;
    classes: { id: string; name: string; academic_year: number } | null;
  } | null;
}

interface RawPaperMarkRow {
  id: string;
  status: "present" | "absent";
  marks: number | string | null;
  paper_exams: {
    id: string;
    class_id: string;
    title: string;
    exam_date: string;
    max_marks: number | string;
    classes: { id: string; name: string; academic_year: number } | null;
  } | null;
}

function buildCombinedMarksList(
  rawAttempts: RawSubmittedOrActiveAttempt[],
  rawPapers: RawPaperMarkRow[]
): StudentMarkListItem[] {
  const marks: StudentMarkListItem[] = [];

  for (const a of rawAttempts) {
    if (a.submitted_at === null) continue;
    const correct = a.correct_count ?? 0;
    const total = a.total_questions ?? 0;
    const pct =
      total > 0 ? Math.round(((correct * 100) / total) * 10) / 10 : 0;

    marks.push({
      id: `online-${a.id}`,
      type: "Online",
      title: a.exams?.title ?? "Online Exam",
      classId: a.exams?.class_id ?? a.exams?.classes?.id ?? "",
      className: a.exams?.classes?.name ?? "Class",
      academicYear: a.exams?.classes?.academic_year ?? 0,
      dateLabel: formatColomboDateTime(a.submitted_at),
      shortDateLabel: formatColomboDate(a.submitted_at),
      sortDateMs: new Date(a.submitted_at).getTime(),
      isAbsent: false,
      percentage: pct,
      percentageLabel: pct.toFixed(1),
      detailLabel: `${correct} / ${total} correct`,
      attemptId: a.id,
    });
  }

  for (const p of rawPapers) {
    if (!p.paper_exams) continue;
    const isAbsent = p.status === "absent" || p.marks === null;
    const maxMarks = Number(p.paper_exams.max_marks) || 100;
    const numericMark = isAbsent ? null : Number(p.marks);
    const pct =
      numericMark !== null && maxMarks > 0
        ? Math.round(((numericMark / maxMarks) * 100) * 10) / 10
        : null;
    const formattedDate = formatDateOnly(p.paper_exams.exam_date);

    marks.push({
      id: `paper-${p.id}`,
      type: "Paper",
      title: p.paper_exams.title,
      classId: p.paper_exams.class_id,
      className: p.paper_exams.classes?.name ?? "Class",
      academicYear: p.paper_exams.classes?.academic_year ?? 0,
      dateLabel: formattedDate,
      shortDateLabel: formattedDate,
      sortDateMs: new Date(`${p.paper_exams.exam_date}T12:00:00+05:30`).getTime(),
      isAbsent,
      percentage: pct,
      percentageLabel:
        numericMark !== null ? formatPercent(numericMark, maxMarks) : "Absent",
      detailLabel:
        numericMark !== null ? `${numericMark} / ${maxMarks}` : "Absent",
      attemptId: null,
    });
  }

  marks.sort((a, b) => b.sortDateMs - a.sortDateMs);
  return marks;
}

/**
 * Fetches all completed online MCQ results and paper-exam marks for the
 * currently authenticated student using strictly the cookie-authenticated
 * Supabase client (enforced by Postgres RLS).
 */
export async function fetchStudentMarksAndClasses(): Promise<{
  classes: StudentClassRef[];
  marks: StudentMarkListItem[];
}> {
  await connection();
  const supabase = await createClient();

  const [classesRes, attemptsRes, paperRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true })
      .limit(100),
    supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, class_id, title, classes(id, name, academic_year))"
      )
      .order("submitted_at", { ascending: false })
      .limit(200),
    supabase
      .from("paper_marks")
      .select(
        "id, status, marks, paper_exams(id, class_id, title, exam_date, max_marks, classes(id, name, academic_year))"
      )
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (classesRes.error || attemptsRes.error || paperRes.error) {
    await logError(
      "student.dashboard.marks",
      classesRes.error ?? attemptsRes.error ?? paperRes.error
    );
    throw new Error("Failed to load student marks.");
  }

  const rawAttempts = (attemptsRes.data ??
    []) as unknown as RawSubmittedOrActiveAttempt[];

  const classes: StudentClassRef[] = (classesRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    academicYear: c.academic_year,
  }));

  const marks = buildCombinedMarksList(
    rawAttempts,
    (paperRes.data ?? []) as unknown as RawPaperMarkRow[]
  );

  return { classes, marks };
}

/**
 * Bounded home dashboard summary via `get_student_home_summary()` RPC
 * (returns only nextExam, latest 3 marks, and latest 3 notes).
 */
export async function fetchStudentHomeData(): Promise<{
  serverNowMs: number;
  nextExam: StudentNextExamItem | null;
  latestMarks: StudentMarkListItem[];
  recentNotes: StudentRecentNoteItem[];
}> {
  await connection();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_student_home_summary");
  if (error || !data) {
    if (error) {
      await logError("student.dashboard.homeSummary", error);
    }
    throw new Error("Failed to load student home dashboard.");
  }

  const payload = data as {
    nextExam?: {
      examId: string;
      title: string;
      className: string;
      academicYear: number;
      opensAt: string;
      closesAt: string;
      durationMinutes: number;
      actionKind: "continue" | "start" | "upcoming";
      attemptId: string | null;
    } | null;
    latestMarks?: Array<{
      id: string;
      type: "Online" | "Paper";
      title: string;
      classId: string;
      className: string;
      academicYear: number;
      sortTs: string;
      isAbsent: boolean;
      percentage: number | null;
      detailLabel: string;
      attemptId: string | null;
      examDate: string | null;
    }>;
    recentNotes?: Array<{
      id: string;
      title: string;
      className: string;
      fileSize: number;
      createdAt: string;
    }>;
  };

  const nextExam: StudentNextExamItem | null = payload.nextExam
    ? {
        examId: payload.nextExam.examId,
        title: payload.nextExam.title,
        className: payload.nextExam.className,
        academicYear: payload.nextExam.academicYear,
        opensAt: payload.nextExam.opensAt,
        closesAt: payload.nextExam.closesAt,
        opensLabel: formatColomboDateTime(payload.nextExam.opensAt),
        closesLabel: formatColomboDateTime(payload.nextExam.closesAt),
        durationMinutes: payload.nextExam.durationMinutes,
        actionKind: payload.nextExam.actionKind,
        attemptId: payload.nextExam.attemptId,
      }
    : null;

  const latestMarks: StudentMarkListItem[] = (payload.latestMarks ?? []).map(
    (m) => {
      const dateLabel =
        m.type === "Paper" && m.examDate
          ? formatDateOnly(m.examDate)
          : formatColomboDateTime(m.sortTs);
      const shortDateLabel =
        m.type === "Paper" && m.examDate
          ? formatDateOnly(m.examDate)
          : formatColomboDate(m.sortTs);

      return {
        id: m.id,
        type: m.type,
        title: m.title,
        classId: m.classId,
        className: m.className,
        academicYear: m.academicYear,
        dateLabel,
        shortDateLabel,
        sortDateMs: new Date(m.sortTs).getTime(),
        isAbsent: Boolean(m.isAbsent),
        percentage: m.percentage,
        percentageLabel:
          m.isAbsent || m.percentage === null
            ? "Absent"
            : Number(m.percentage).toFixed(1),
        detailLabel: m.detailLabel,
        attemptId: m.attemptId,
      };
    }
  );

  const recentNotes: StudentRecentNoteItem[] = (payload.recentNotes ?? []).map(
    (n) => ({
      id: n.id,
      title: n.title,
      className: n.className,
      fileSizeLabel: formatFileSize(n.fileSize),
      uploadedDateLabel: formatColomboDate(n.createdAt),
    })
  );

  return {
    serverNowMs: Date.now(),
    nextExam,
    latestMarks,
    recentNotes,
  };
}


export interface StudentTrendComparisonItem {
  examId: string;
  title: string;
  classId: string;
  className: string;
  shortDateLabel: string;
  studentPercent: number;
  classAvgPercent: number;
}

export async function fetchStudentMarksTrend(): Promise<
  StudentTrendComparisonItem[]
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_student_marks_trend");

  if (error) {
    await logError("student.marks.trend", error);
    return [];
  }

  return (
    (data ?? []) as Array<{
      exam_id: string;
      title: string;
      class_id: string;
      class_name: string;
      submitted_at: string;
      student_percent: number | string;
      class_avg_percent: number | string;
    }>
  ).map((row) => ({
    examId: row.exam_id,
    title: row.title,
    classId: row.class_id,
    className: row.class_name,
    shortDateLabel: formatColomboDate(row.submitted_at),
    studentPercent: Number(row.student_percent),
    classAvgPercent: Number(row.class_avg_percent),
  }));
}
