import "server-only";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDateTime, formatDateOnly } from "@/lib/utils/datetime";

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
  marks: number;
}

export interface PaperExamGroup {
  groupKey: string;
  classId: string;
  className: string;
  academicYear: number;
  title: string;
  examDate: string;
  examDateLabel: string;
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
  requestedExamId?: string
): Promise<{
  exams: ExamOptionSummary[];
  selectedExam: ExamOptionSummary | null;
  onlineRows: OnlineExamStudentRow[];
  onlineStats: OnlineExamSummaryStats | null;
  classesWithStudents: PaperClassWithStudents[];
  paperGroups: PaperExamGroup[];
}> {
  const supabase = await createClient();

  // Only load the data needed for the active tab
  if (activeTab === "paper") {
    const [classesRes, paperMarksRes] = await Promise.all([
      supabase
        .from("classes")
        .select(
          "id, name, academic_year, enrollments(profiles(id, full_name, student_code, is_active))"
        )
        .order("academic_year", { ascending: false })
        .order("name", { ascending: true }),
      supabase
        .from("paper_marks")
        .select(
          "id, student_id, class_id, title, exam_date, marks, classes(name, academic_year), profiles(full_name, student_code)"
        )
        .order("exam_date", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    if (classesRes.error || paperMarksRes.error) {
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

    const rawPaperRows = (paperMarksRes.data ?? []) as unknown as Array<{
      id: string;
      student_id: string;
      class_id: string;
      title: string;
      exam_date: string;
      marks: number | string;
      classes: { name: string; academic_year: number } | null;
      profiles: { full_name: string; student_code: string | null } | null;
    }>;

    const groupMap = new Map<string, PaperExamGroup>();
    for (const row of rawPaperRows) {
      const key = `${row.class_id}::${row.exam_date}::${row.title}`;
      let group = groupMap.get(key);
      if (!group) {
        group = {
          groupKey: key,
          classId: row.class_id,
          className: row.classes?.name ?? "Class",
          academicYear: row.classes?.academic_year ?? 0,
          title: row.title,
          examDate: row.exam_date,
          examDateLabel: formatDateOnly(row.exam_date),
          averageLabel: "—",
          entries: [],
        };
        groupMap.set(key, group);
      }

      group.entries.push({
        markId: row.id,
        studentId: row.student_id,
        fullName: row.profiles?.full_name ?? "Student",
        studentCode: row.profiles?.student_code ?? "—",
        marks: Number(row.marks),
      });
    }

    const paperGroups = Array.from(groupMap.values()).map((group) => {
      group.entries.sort((a, b) => a.studentCode.localeCompare(b.studentCode));
      const avg =
        group.entries.length > 0
          ? group.entries.reduce((acc, e) => acc + e.marks, 0) /
            group.entries.length
          : 0;
      return {
        ...group,
        averageLabel: `${avg.toFixed(1)}%`,
      };
    });

    return {
      exams: [],
      selectedExam: null,
      onlineRows: [],
      onlineStats: null,
      classesWithStudents,
      paperGroups,
    };
  }

  const examsRes = await supabase
    .from("exams")
    .select(
      "id, class_id, title, opens_at, closes_at, is_published, classes(name, academic_year)"
    )
    .order("opens_at", { ascending: false });

  if (examsRes.error) {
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
    // Always finalize any expired unsubmitted attempts before reading results
    await supabase.rpc("finalize_expired_attempts", {
      p_exam_id: selectedExam.id,
    });

    const [enrolledRes, attemptsRes] = await Promise.all([
      supabase
        .from("enrollments")
        .select("student_id, profiles(id, full_name, student_code)")
        .eq("class_id", selectedExam.classId),
      supabase
        .from("attempts")
        .select(
          "id, student_id, deadline_at, submitted_at, correct_count, total_questions, violation_count, profiles(id, full_name, student_code)"
        )
        .eq("exam_id", selectedExam.id),
    ]);

    if (enrolledRes.error || attemptsRes.error) {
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
      .eq("student_id", studentId),
    supabase
      .from("paper_marks")
      .select("id, title, exam_date, marks, classes(name, academic_year)")
      .eq("student_id", studentId),
  ]);

  if (attemptsRes.error || paperRes.error) {
    throw new Error("Failed to load student marks.");
  }

  let rawAttempts = (attemptsRes.data ?? []) as unknown as Array<{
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

  const nowMs = Date.now();
  const expiredExamIds = Array.from(
    new Set(
      rawAttempts
        .filter(
          (a) =>
            a.submitted_at === null &&
            new Date(a.deadline_at).getTime() <= nowMs
        )
        .map((a) => a.exam_id)
    )
  );

  if (expiredExamIds.length > 0) {
    await Promise.all(
      expiredExamIds.map((examId) =>
        supabase.rpc("finalize_expired_attempts", { p_exam_id: examId })
      )
    );
    const refreshed = await supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, title, classes(name, academic_year))"
      )
      .eq("student_id", studentId);
    if (!refreshed.error && refreshed.data) {
      rawAttempts = refreshed.data as unknown as typeof rawAttempts;
    }
  }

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
    title: string;
    exam_date: string;
    marks: number | string;
    classes: { name: string; academic_year: number } | null;
  }>;

  for (const p of rawPapers) {
    const score = Number(p.marks).toFixed(1);
    combined.push({
      id: `paper-${p.id}`,
      type: "Paper",
      title: p.title,
      className: p.classes?.name ?? "Class",
      academicYear: p.classes?.academic_year ?? 0,
      dateLabel: formatDateOnly(p.exam_date),
      sortDateMs: new Date(`${p.exam_date}T12:00:00+05:30`).getTime(),
      scoreLabel: `${score}%`,
      detailLabel: `${score} / 100`,
    });
  }

  combined.sort((a, b) => b.sortDateMs - a.sortDateMs);

  return combined;
}
