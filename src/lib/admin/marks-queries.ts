import "server-only";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDateTime, formatDateOnly } from "@/lib/utils/datetime";
import { calculatePercent, formatPercent } from "@/lib/utils/format";

export type AttemptStatusLabel =
  | "Not started"
  | "In progress"
  | "Submitted"
  | "Missed";

export interface ExamOptionSummary {
  id: string;
  classId: string;
  title: string;
  className: string;
  academicYear: number;
  opensAtIso: string;
  closesAtIso: string;
  isPublished: boolean;
}

export interface OnlineExamStudentRow {
  studentId: string;
  fullName: string;
  studentCode: string;
  attemptId: string | null;
  status: AttemptStatusLabel;
  correctCount: number | null;
  totalQuestions: number | null;
  percentage: number | null;
  percentageLabel: string;
  submittedAtIso: string | null;
  submittedAtLabel: string;
  violationCount: number;
}

export interface OnlineExamSummaryStats {
  enrolledCount: number;
  submittedCount: number;
  averageLabel: string;
  highestLabel: string;
  lowestLabel: string;
}

export interface PaperClassWithStudents {
  id: string;
  name: string;
  academicYear: number;
  students: Array<{
    id: string;
    fullName: string;
    studentCode: string;
  }>;
}

export interface PaperExamMarkEntry {
  markId: string;
  studentId: string;
  fullName: string;
  studentCode: string;
  status: "present" | "absent";
  marks: number | null;
  percentLabel: string;
}

export interface PaperExamGroup {
  paperExamId: string;
  groupKey: string;
  classId: string;
  className: string;
  academicYear: number;
  title: string;
  examDate: string;
  examDateLabel: string;
  maxMarks: number;
  averageLabel: string;
  entries: PaperExamMarkEntry[];
}

export interface StudentCombinedMarkRow {
  id: string;
  type: "Online" | "Paper";
  title: string;
  className: string;
  academicYear: number;
  dateLabel: string;
  sortDateMs: number;
  scoreLabel: string;
  detailLabel: string;
  attemptId?: string;
}

export async function fetchAdminMarksOverviewData(
  activeTab: "online" | "paper",
  requestedExamId?: string,
  paperPagination?: { from: number; to: number }
): Promise<{
  exams: ExamOptionSummary[];
  selectedExam: ExamOptionSummary | null;
  onlineRows: OnlineExamStudentRow[];
  onlineStats: OnlineExamSummaryStats | null;
  classesWithStudents: PaperClassWithStudents[];
  paperGroups: PaperExamGroup[];
  paperTotalCount: number;
}> {
  const supabase = await createClient();

  // Only load the data needed for the active tab
  if (activeTab === "paper") {
    const from = paperPagination?.from ?? 0;
    const to = paperPagination?.to ?? 24;
    const [classesRes, paperMarksRes] = await Promise.all([
      supabase
        .from("classes")
        .select(
          "id, name, academic_year, enrollments(profiles(id, full_name, student_code, is_active))"
        )
        .eq("is_archived", false)
        .order("academic_year", { ascending: false })
        .order("name", { ascending: true })
        .limit(100),
      supabase
        .from("paper_exams")
        .select(
          "id, class_id, title, exam_date, max_marks, classes(name, academic_year), paper_marks(id, student_id, status, marks, profiles(full_name, student_code))",
          { count: "exact" }
        )
        .order("exam_date", { ascending: false })
        .order("created_at", { ascending: false })
        .range(from, to),
    ]);

    if (classesRes.error || paperMarksRes.error) {
      await logError(
        "admin.marks.paperList",
        classesRes.error ?? paperMarksRes.error
      );
      throw new Error("Failed to load paper marks data.");
    }

    const rawClasses = (classesRes.data ?? []) as unknown as Array<{
      id: string;
      name: string;
      academic_year: number;
      enrollments: Array<{
        profiles: {
          id: string;
          full_name: string;
          student_code: string | null;
          is_active: boolean;
        } | null;
      }> | null;
    }>;

    const classesWithStudents: PaperClassWithStudents[] = rawClasses.map(
      (cls) => {
        const students = (cls.enrollments ?? [])
          .map((en) => en.profiles)
          .filter(
            (
              p
            ): p is {
              id: string;
              full_name: string;
              student_code: string | null;
              is_active: boolean;
            } => p !== null && p.is_active
          )
          .map((p) => ({
            id: p.id,
            fullName: p.full_name,
            studentCode: p.student_code ?? "—",
          }))
          .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

        return {
          id: cls.id,
          name: cls.name,
          academicYear: cls.academic_year,
          students,
        };
      }
    );

    const rawPaperExams = (paperMarksRes.data ?? []) as unknown as Array<{
      id: string;
      class_id: string;
      title: string;
      exam_date: string;
      max_marks: number | string;
      classes: { name: string; academic_year: number } | null;
      paper_marks: Array<{
        id: string;
        student_id: string;
        status: "present" | "absent";
        marks: number | string | null;
        profiles: { full_name: string; student_code: string | null } | null;
      }> | null;
    }>;

    const paperGroups: PaperExamGroup[] = rawPaperExams.map((exam) => {
      const maxMarks = Number(exam.max_marks) || 100;
      const entries: PaperExamMarkEntry[] = (exam.paper_marks ?? [])
        .map((row) => {
          const isAbsent = row.status === "absent" || row.marks === null;
          const numericMarks = isAbsent ? null : Number(row.marks);
          return {
            markId: row.id,
            studentId: row.student_id,
            fullName: row.profiles?.full_name ?? "Student",
            studentCode: row.profiles?.student_code ?? "—",
            status: (isAbsent ? "absent" : "present") as "present" | "absent",
            marks: numericMarks,
            percentLabel:
              numericMarks !== null
                ? `${formatPercent(numericMarks, maxMarks)}%`
                : "Absent",
          };
        })
        .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

      const presentEntries = entries.filter(
        (e): e is PaperExamMarkEntry & { marks: number } =>
          e.status === "present" && e.marks !== null
      );

      const avgPercent =
        presentEntries.length > 0
          ? presentEntries.reduce(
              (acc, e) => acc + calculatePercent(e.marks, maxMarks),
              0
            ) / presentEntries.length
          : null;

      return {
        paperExamId: exam.id,
        groupKey: exam.id,
        classId: exam.class_id,
        className: exam.classes?.name ?? "Class",
        academicYear: exam.classes?.academic_year ?? 0,
        title: exam.title,
        examDate: exam.exam_date,
        examDateLabel: formatDateOnly(exam.exam_date),
        maxMarks,
        averageLabel: avgPercent !== null ? `${avgPercent.toFixed(1)}%` : "—",
        entries,
      };
    });

    return {
      exams: [],
      selectedExam: null,
      onlineRows: [],
      onlineStats: null,
      classesWithStudents,
      paperGroups,
      paperTotalCount: paperMarksRes.count ?? paperGroups.length,
    };
  }

  const examsRes = await supabase
    .from("exams")
    .select(
      "id, class_id, title, opens_at, closes_at, is_published, classes(name, academic_year)"
    )
    .order("opens_at", { ascending: false })
    .limit(200);

  if (examsRes.error) {
    await logError("admin.marks.examsList", examsRes.error);
    throw new Error("Failed to load exams.");
  }

  const rawExams = (examsRes.data ?? []) as unknown as Array<{
    id: string;
    class_id: string;
    title: string;
    opens_at: string;
    closes_at: string;
    is_published: boolean;
    classes: { name: string; academic_year: number } | null;
  }>;

  const exams: ExamOptionSummary[] = rawExams.map((e) => ({
    id: e.id,
    classId: e.class_id,
    title: e.title,
    className: e.classes?.name ?? "Class",
    academicYear: e.classes?.academic_year ?? 0,
    opensAtIso: e.opens_at,
    closesAtIso: e.closes_at,
    isPublished: e.is_published,
  }));

  const selectedExam =
    (requestedExamId
      ? exams.find((e) => e.id === requestedExamId)
      : undefined) ??
    exams[0] ??
    null;

  let onlineRows: OnlineExamStudentRow[] = [];
  let onlineStats: OnlineExamSummaryStats | null = null;

  if (selectedExam) {
    const [enrolledRes, attemptsRes] = await Promise.all([
      supabase
        .from("enrollments")
        .select("student_id, profiles(id, full_name, student_code)")
        .eq("class_id", selectedExam.classId)
        .limit(1000),
      supabase
        .from("attempts")
        .select(
          "id, student_id, deadline_at, submitted_at, correct_count, total_questions, violation_count, profiles(id, full_name, student_code)"
        )
        .eq("exam_id", selectedExam.id)
        .limit(1000),
    ]);

    if (enrolledRes.error || attemptsRes.error) {
      await logError(
        "admin.marks.onlineResults",
        enrolledRes.error ?? attemptsRes.error,
        { examId: selectedExam.id, classId: selectedExam.classId }
      );
      throw new Error("Failed to load exam attempts.");
    }

    const rawEnrolled = (enrolledRes.data ?? []) as unknown as Array<{
      student_id: string;
      profiles: {
        id: string;
        full_name: string;
        student_code: string | null;
      } | null;
    }>;

    const rawAttempts = (attemptsRes.data ?? []) as unknown as Array<{
      id: string;
      student_id: string;
      deadline_at: string;
      submitted_at: string | null;
      correct_count: number | null;
      total_questions: number | null;
      violation_count: number;
      profiles: {
        id: string;
        full_name: string;
        student_code: string | null;
      } | null;
    }>;

    const attemptByStudent = new Map<string, (typeof rawAttempts)[number]>();
    for (const a of rawAttempts) {
      attemptByStudent.set(a.student_id, a);
    }

    const studentMap = new Map<
      string,
      { id: string; fullName: string; studentCode: string }
    >();

    for (const row of rawEnrolled) {
      if (row.profiles) {
        studentMap.set(row.profiles.id, {
          id: row.profiles.id,
          fullName: row.profiles.full_name,
          studentCode: row.profiles.student_code ?? "—",
        });
      }
    }

    // Include any student who has an attempt even if unenrolled later
    for (const a of rawAttempts) {
      if (a.profiles && !studentMap.has(a.profiles.id)) {
        studentMap.set(a.profiles.id, {
          id: a.profiles.id,
          fullName: a.profiles.full_name,
          studentCode: a.profiles.student_code ?? "—",
        });
      }
    }

    const nowMs = Date.now();
    const closesMs = new Date(selectedExam.closesAtIso).getTime();

    onlineRows = Array.from(studentMap.values()).map((student) => {
      const attempt = attemptByStudent.get(student.id) ?? null;

      if (!attempt) {
        return {
          studentId: student.id,
          fullName: student.fullName,
          studentCode: student.studentCode,
          attemptId: null,
          status: nowMs >= closesMs ? "Missed" : "Not started",
          correctCount: null,
          totalQuestions: null,
          percentage: null,
          percentageLabel: "—",
          submittedAtIso: null,
          submittedAtLabel: "—",
          violationCount: 0,
        };
      }

      if (attempt.submitted_at === null) {
        return {
          studentId: student.id,
          fullName: student.fullName,
          studentCode: student.studentCode,
          attemptId: attempt.id,
          status: "In progress",
          correctCount: null,
          totalQuestions: null,
          percentage: null,
          percentageLabel: "—",
          submittedAtIso: null,
          submittedAtLabel: "—",
          violationCount: attempt.violation_count ?? 0,
        };
      }

      const correct = attempt.correct_count ?? 0;
      const total = attempt.total_questions ?? 0;
      const pct =
        total > 0 ? Math.round(((correct * 100) / total) * 10) / 10 : 0;

      return {
        studentId: student.id,
        fullName: student.fullName,
        studentCode: student.studentCode,
        attemptId: attempt.id,
        status: "Submitted",
        correctCount: correct,
        totalQuestions: total,
        percentage: pct,
        percentageLabel: `${pct.toFixed(1)}%`,
        submittedAtIso: attempt.submitted_at,
        submittedAtLabel: formatColomboDateTime(attempt.submitted_at),
        violationCount: attempt.violation_count ?? 0,
      };
    });

    onlineRows.sort((a, b) => a.fullName.localeCompare(b.fullName));

    const submittedScores = onlineRows
      .filter((r) => r.status === "Submitted" && r.percentage !== null)
      .map((r) => r.percentage as number);

    const submittedCount = submittedScores.length;
    if (submittedCount > 0) {
      const sum = submittedScores.reduce((acc, val) => acc + val, 0);
      const avg = sum / submittedCount;
      const highest = Math.max(...submittedScores);
      const lowest = Math.min(...submittedScores);

      onlineStats = {
        enrolledCount: onlineRows.length,
        submittedCount,
        averageLabel: `${avg.toFixed(1)}%`,
        highestLabel: `${highest.toFixed(1)}%`,
        lowestLabel: `${lowest.toFixed(1)}%`,
      };
    } else {
      onlineStats = {
        enrolledCount: onlineRows.length,
        submittedCount: 0,
        averageLabel: "—",
        highestLabel: "—",
        lowestLabel: "—",
      };
    }
  }

  return {
    exams,
    selectedExam,
    onlineRows,
    onlineStats,
    classesWithStudents: [],
    paperGroups: [],
    paperTotalCount: 0,
  };
}

export async function fetchStudentCombinedMarksForAdmin(
  studentId: string
): Promise<StudentCombinedMarkRow[]> {
  const supabase = await createClient();

  const [attemptsRes, paperRes] = await Promise.all([
    supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, title, classes(name, academic_year))"
      )
      .eq("student_id", studentId)
      .order("submitted_at", { ascending: false })
      .limit(200),
    supabase
      .from("paper_marks")
      .select(
        "id, status, marks, paper_exams(id, title, exam_date, max_marks, classes(name, academic_year))"
      )
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (attemptsRes.error || paperRes.error) {
    await logError(
      "admin.marks.studentHistory",
      attemptsRes.error ?? paperRes.error,
      { studentId }
    );
    throw new Error("Failed to load student marks.");
  }

  const rawAttempts = (attemptsRes.data ?? []) as unknown as Array<{
    id: string;
    exam_id: string;
    deadline_at: string;
    submitted_at: string | null;
    correct_count: number | null;
    total_questions: number | null;
    exams: {
      id: string;
      title: string;
      classes: { name: string; academic_year: number } | null;
    } | null;
  }>;

  const combined: StudentCombinedMarkRow[] = [];

  for (const a of rawAttempts) {
    if (a.submitted_at === null) {
      combined.push({
        id: `online-${a.id}`,
        type: "Online",
        title: a.exams?.title ?? "Online Exam",
        className: a.exams?.classes?.name ?? "Class",
        academicYear: a.exams?.classes?.academic_year ?? 0,
        dateLabel: "In progress",
        sortDateMs: new Date(a.deadline_at).getTime(),
        scoreLabel: "In progress",
        detailLabel: "Attempt not submitted yet",
        attemptId: a.id,
      });
      continue;
    }

    const correct = a.correct_count ?? 0;
    const total = a.total_questions ?? 0;
    const pct = total > 0 ? ((correct * 100) / total).toFixed(1) : "0.0";

    combined.push({
      id: `online-${a.id}`,
      type: "Online",
      title: a.exams?.title ?? "Online Exam",
      className: a.exams?.classes?.name ?? "Class",
      academicYear: a.exams?.classes?.academic_year ?? 0,
      dateLabel: formatColomboDateTime(a.submitted_at),
      sortDateMs: new Date(a.submitted_at).getTime(),
      scoreLabel: `${pct}%`,
      detailLabel: `${correct} / ${total} correct`,
      attemptId: a.id,
    });
  }

  const rawPapers = (paperRes.data ?? []) as unknown as Array<{
    id: string;
    status: "present" | "absent";
    marks: number | string | null;
    paper_exams: {
      id: string;
      title: string;
      exam_date: string;
      max_marks: number | string;
      classes: { name: string; academic_year: number } | null;
    } | null;
  }>;

  for (const p of rawPapers) {
    if (!p.paper_exams) continue;
    const isAbsent = p.status === "absent" || p.marks === null;
    const maxMarks = Number(p.paper_exams.max_marks) || 100;
    const numericMarks = isAbsent ? null : Number(p.marks);

    combined.push({
      id: `paper-${p.id}`,
      type: "Paper",
      title: p.paper_exams.title,
      className: p.paper_exams.classes?.name ?? "Class",
      academicYear: p.paper_exams.classes?.academic_year ?? 0,
      dateLabel: formatDateOnly(p.paper_exams.exam_date),
      sortDateMs: new Date(`${p.paper_exams.exam_date}T12:00:00+05:30`).getTime(),
      scoreLabel:
        numericMarks !== null
          ? `${formatPercent(numericMarks, maxMarks)}%`
          : "Absent",
      detailLabel:
        numericMarks !== null ? `${numericMarks} / ${maxMarks}` : "Absent",
    });
  }

  combined.sort((a, b) => b.sortDateMs - a.sortDateMs);

  return combined;
}
