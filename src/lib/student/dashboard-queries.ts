import "server-only";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  formatColomboDate,
  formatColomboDateTime,
  formatDateOnly,
} from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";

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
  percentage: number;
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
  class_id: string;
  title: string;
  exam_date: string;
  marks: number | string;
  classes: { id: string; name: string; academic_year: number } | null;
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
      percentage: pct,
      percentageLabel: pct.toFixed(1),
      detailLabel: `${correct} / ${total} correct`,
      attemptId: a.id,
    });
  }

  for (const p of rawPapers) {
    const numericMark = Math.round(Number(p.marks) * 10) / 10;
    const formattedDate = formatDateOnly(p.exam_date);

    marks.push({
      id: `paper-${p.id}`,
      type: "Paper",
      title: p.title,
      classId: p.class_id,
      className: p.classes?.name ?? "Class",
      academicYear: p.classes?.academic_year ?? 0,
      dateLabel: formattedDate,
      shortDateLabel: formattedDate,
      sortDateMs: new Date(`${p.exam_date}T12:00:00+05:30`).getTime(),
      percentage: numericMark,
      percentageLabel: numericMark.toFixed(1),
      detailLabel: `${numericMark.toFixed(1)} / 100`,
      attemptId: null,
    });
  }

  marks.sort((a, b) => b.sortDateMs - a.sortDateMs);
  return marks;
}

async function finalizeAndRefreshAttemptsIfExpired(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rawAttempts: RawSubmittedOrActiveAttempt[],
  nowMs: number
): Promise<RawSubmittedOrActiveAttempt[]> {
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

  if (expiredExamIds.length === 0) {
    return rawAttempts;
  }

  await Promise.all(
    expiredExamIds.map((examId) =>
      supabase.rpc("finalize_expired_attempts", { p_exam_id: examId })
    )
  );

  const refreshed = await supabase
    .from("attempts")
    .select(
      "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, class_id, title, classes(id, name, academic_year))"
    );

  if (!refreshed.error && refreshed.data) {
    return refreshed.data as unknown as RawSubmittedOrActiveAttempt[];
  }

  return rawAttempts;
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
      .order("name", { ascending: true }),
    supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, class_id, title, classes(id, name, academic_year))"
      ),
    supabase
      .from("paper_marks")
      .select(
        "id, class_id, title, exam_date, marks, classes(id, name, academic_year)"
      ),
  ]);

  if (classesRes.error || attemptsRes.error || paperRes.error) {
    throw new Error("Failed to load student marks.");
  }

  const rawAttempts = await finalizeAndRefreshAttemptsIfExpired(
    supabase,
    (attemptsRes.data ?? []) as unknown as RawSubmittedOrActiveAttempt[],
    Date.now()
  );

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
 * Single parallel batch for /home (no duplicate attempts query).
 */
export async function fetchStudentHomeData(): Promise<{
  nextExam: StudentNextExamItem | null;
  latestMarks: StudentMarkListItem[];
  recentNotes: StudentRecentNoteItem[];
}> {
  await connection();
  const supabase = await createClient();

  const [examsRes, attemptsRes, paperRes, notesRes] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, title, opens_at, closes_at, duration_minutes, classes(name, academic_year)"
      )
      .eq("is_published", true)
      .order("opens_at", { ascending: true }),
    supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, exams(id, class_id, title, classes(id, name, academic_year))"
      ),
    supabase
      .from("paper_marks")
      .select(
        "id, class_id, title, exam_date, marks, classes(id, name, academic_year)"
      )
      .order("exam_date", { ascending: false })
      .limit(3),
    // Exclude file_path so storage paths are never sent to the browser
    supabase
      .from("notes")
      .select("id, title, file_size, created_at, classes(name)")
      .order("created_at", { ascending: false })
      .limit(3),
  ]);

  if (
    examsRes.error ||
    attemptsRes.error ||
    paperRes.error ||
    notesRes.error
  ) {
    throw new Error("Failed to load student home dashboard.");
  }

  const nowMs = Date.now();
  const rawAttempts = await finalizeAndRefreshAttemptsIfExpired(
    supabase,
    (attemptsRes.data ?? []) as unknown as RawSubmittedOrActiveAttempt[],
    nowMs
  );

  const attemptByExam = new Map<string, RawSubmittedOrActiveAttempt>();
  for (const a of rawAttempts) {
    attemptByExam.set(a.exam_id, a);
  }

  const rawExams = (examsRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    opens_at: string;
    closes_at: string;
    duration_minutes: number;
    classes: { name: string; academic_year: number } | null;
  }>;

  const candidates: Array<{
    item: StudentNextExamItem;
    priority: number;
    sortMs: number;
  }> = [];

  for (const exam of rawExams) {
    const opensMs = new Date(exam.opens_at).getTime();
    const closesMs = new Date(exam.closes_at).getTime();
    const attempt = attemptByExam.get(exam.id) ?? null;

    if (attempt) {
      const isInProgress =
        attempt.submitted_at === null &&
        nowMs < new Date(attempt.deadline_at).getTime();

      if (isInProgress) {
        candidates.push({
          priority: 0,
          sortMs: new Date(attempt.deadline_at).getTime(),
          item: {
            examId: exam.id,
            title: exam.title,
            className: exam.classes?.name ?? "Class",
            academicYear: exam.classes?.academic_year ?? 0,
            opensLabel: formatColomboDateTime(exam.opens_at),
            closesLabel: formatColomboDateTime(exam.closes_at),
            durationMinutes: exam.duration_minutes,
            actionKind: "continue",
            attemptId: attempt.id,
          },
        });
      }
      continue;
    }

    if (nowMs >= opensMs && nowMs < closesMs) {
      candidates.push({
        priority: 1,
        sortMs: closesMs,
        item: {
          examId: exam.id,
          title: exam.title,
          className: exam.classes?.name ?? "Class",
          academicYear: exam.classes?.academic_year ?? 0,
          opensLabel: formatColomboDateTime(exam.opens_at),
          closesLabel: formatColomboDateTime(exam.closes_at),
          durationMinutes: exam.duration_minutes,
          actionKind: "start",
          attemptId: null,
        },
      });
    } else if (nowMs < opensMs) {
      candidates.push({
        priority: 2,
        sortMs: opensMs,
        item: {
          examId: exam.id,
          title: exam.title,
          className: exam.classes?.name ?? "Class",
          academicYear: exam.classes?.academic_year ?? 0,
          opensLabel: formatColomboDateTime(exam.opens_at),
          closesLabel: formatColomboDateTime(exam.closes_at),
          durationMinutes: exam.duration_minutes,
          actionKind: "upcoming",
          attemptId: null,
        },
      });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || a.sortMs - b.sortMs);
  const nextExam = candidates[0]?.item ?? null;

  const latestMarks = buildCombinedMarksList(
    rawAttempts,
    (paperRes.data ?? []) as unknown as RawPaperMarkRow[]
  ).slice(0, 3);

  const rawNotes = (notesRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    file_size: number;
    created_at: string;
    classes: { name: string } | null;
  }>;

  const recentNotes: StudentRecentNoteItem[] = rawNotes.map((n) => ({
    id: n.id,
    title: n.title,
    className: n.classes?.name ?? "Class",
    fileSizeLabel: formatFileSize(n.file_size),
    uploadedDateLabel: formatColomboDate(n.created_at),
  }));

  return {
    nextExam,
    latestMarks,
    recentNotes,
  };
}
