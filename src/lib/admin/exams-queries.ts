import "server-only";
import type { ExamClassOption } from "@/app/(admin)/admin/exams/CreateExamCard";
import type { AdminExamListItem } from "@/app/(admin)/admin/exams/ExamListRowCard";
import type { AdminExamQuestionItem } from "@/app/(admin)/admin/exams/[examId]/ExamQuestionsSection";
import {
  formatMarksPerQuestion,
  getExamLockState,
  getExamStatusInfo,
  type ExamLockState,
  type ExamStatusInfo,
  type McqOption,
} from "@/lib/exams/status";
import { createClient } from "@/lib/supabase/server";
import {
  formatColomboDateTime,
  utcIsoToColomboDateTimeLocal,
} from "@/lib/utils/datetime";

interface RawExamListRow {
  id: string;
  title: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  is_published: boolean;
  classes: {
    id: string;
    name: string;
    academic_year: number;
  } | null;
  questions: Array<{ count: number }> | null;
  attempts: Array<{ count: number }> | null;
}

interface RawExamDetailRow {
  id: string;
  class_id: string;
  title: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  is_published: boolean;
  classes: {
    id: string;
    name: string;
    academic_year: number;
  } | null;
}

interface RawQuestionWithKey {
  id: string;
  position: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_keys:
    | { correct_option: McqOption }
    | Array<{ correct_option: McqOption }>
    | null;
}

export async function fetchAdminExamsListData(): Promise<{
  classes: ExamClassOption[];
  exams: AdminExamListItem[];
  defaultOpensLocal: string;
  defaultClosesLocal: string;
}> {
  const supabase = await createClient();

  const [classesRes, examsRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("exams")
      .select(
        "id, title, opens_at, closes_at, duration_minutes, is_published, classes(id, name, academic_year), questions(count), attempts(count)"
      )
      .order("opens_at", { ascending: false }),
  ]);

  if (classesRes.error || examsRes.error) {
    throw new Error("Failed to load exams or classes.");
  }

  const classes: ExamClassOption[] = classesRes.data ?? [];
  const rawExams = (examsRes.data ?? []) as unknown as RawExamListRow[];
  const nowMs = Date.now();

  const nextHourUtc = new Date(
    Math.ceil(nowMs / 3_600_000) * 3_600_000 + 3_600_000
  );
  const twoHoursLaterUtc = new Date(nextHourUtc.getTime() + 2 * 3_600_000);

  const exams: AdminExamListItem[] = rawExams.map((row) => {
    const questionCount = row.questions?.[0]?.count ?? 0;
    const attemptCount = row.attempts?.[0]?.count ?? 0;
    const statusInfo = getExamStatusInfo(row, nowMs);
    const lockState = getExamLockState(row, attemptCount, nowMs);

    return {
      id: row.id,
      title: row.title,
      className: row.classes?.name ?? "Unknown class",
      academicYear: row.classes?.academic_year ?? 0,
      opensLabel: formatColomboDateTime(row.opens_at),
      closesLabel: formatColomboDateTime(row.closes_at),
      durationMinutes: row.duration_minutes,
      isPublished: row.is_published,
      statusLabel: statusInfo.label,
      statusBadgeVariant: statusInfo.badgeVariant,
      questionCount,
      marksPerQuestionLabel: formatMarksPerQuestion(questionCount),
      attemptCount,
      canUnpublish: lockState.canUnpublish,
      canDelete: lockState.canDelete,
    };
  });

  return {
    classes,
    exams,
    defaultOpensLocal: utcIsoToColomboDateTimeLocal(nextHourUtc.toISOString()),
    defaultClosesLocal: utcIsoToColomboDateTimeLocal(
      twoHoursLaterUtc.toISOString()
    ),
  };
}

export async function fetchAdminExamDetailData(examId: string): Promise<{
  exam: RawExamDetailRow;
  classes: ExamClassOption[];
  questions: AdminExamQuestionItem[];
  attemptCount: number;
  statusInfo: ExamStatusInfo;
  lockState: ExamLockState;
  marksPerQuestionLabel: string;
  initialOpensLocal: string;
  initialClosesLocal: string;
} | null> {
  const supabase = await createClient();

  const [examRes, classesRes, questionsRes, attemptsCountRes] =
    await Promise.all([
      supabase
        .from("exams")
        .select(
          "id, class_id, title, opens_at, closes_at, duration_minutes, is_published, classes(id, name, academic_year)"
        )
        .eq("id", examId)
        .maybeSingle<RawExamDetailRow>(),
      supabase
        .from("classes")
        .select("id, name, academic_year")
        .order("academic_year", { ascending: false })
        .order("name", { ascending: true }),
      supabase
        .from("questions")
        .select(
          "id, position, question_text, option_a, option_b, option_c, option_d, question_keys(correct_option)"
        )
        .eq("exam_id", examId)
        .order("position", { ascending: true }),
      supabase
        .from("attempts")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", examId),
    ]);

  if (examRes.error) {
    throw new Error("Failed to load exam details.");
  }

  if (!examRes.data) {
    return null;
  }

  if (classesRes.error || questionsRes.error || attemptsCountRes.error) {
    throw new Error("Failed to load exam questions or class list.");
  }

  const exam = examRes.data;
  const classes: ExamClassOption[] = classesRes.data ?? [];
  const attemptCount = attemptsCountRes.count ?? 0;

  const rawQuestions = (questionsRes.data ??
    []) as unknown as RawQuestionWithKey[];

  const questions: AdminExamQuestionItem[] = rawQuestions.map((row) => {
    const keyObj = Array.isArray(row.question_keys)
      ? row.question_keys[0]
      : row.question_keys;

    return {
      id: row.id,
      position: row.position,
      question_text: row.question_text,
      option_a: row.option_a,
      option_b: row.option_b,
      option_c: row.option_c,
      option_d: row.option_d,
      correct_option: keyObj?.correct_option ?? "A",
    };
  });

  const nowMs = Date.now();
  const statusInfo = getExamStatusInfo(exam, nowMs);
  const lockState = getExamLockState(exam, attemptCount, nowMs);

  return {
    exam,
    classes,
    questions,
    attemptCount,
    statusInfo,
    lockState,
    marksPerQuestionLabel: formatMarksPerQuestion(questions.length),
    initialOpensLocal: utcIsoToColomboDateTimeLocal(exam.opens_at),
    initialClosesLocal: utcIsoToColomboDateTimeLocal(exam.closes_at),
  };
}
